// apps/tool-audio-converter/src/pages/audio-converter-landing.component.ts
import { Component, ChangeDetectionStrategy, OnInit, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  FileTransferService,
  PresetChipItem,
  ToastService,
  ToolHeroComponent,
  ToolI18nService,
} from '@acklet/tool-shell';
import {
  AUDIO_LIMITS,
  AudioFileStoreService,
  AudioHeroPresetChip,
  navigateToAudioScreen,
} from '@acklet/audio';
import { AUDIO_CONVERTER_CONTENT } from '../config/audio-converter.content';
import { AudioConverterStateService } from '../services/audio-converter-state.service';
import { resolveActiveOperationFromLocation, applyOperationSeoTags } from '@acklet/shared';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-audio-converter-landing',
  standalone: true,
  imports: [ToolHeroComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-tool-hero
      headingId="audio-converter-hero-heading"
      [headlines]="heroHeadlines"
      [headlineIntervalMs]="activeOperation ? 0 : 4000"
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
      [showDropOverlay]="false"
      [popularLabel]="content.landing.popularLabel"
      [popularAriaLabel]="content.landing.popularAriaLabel"
      [chipGroups]="content.landing.popularChipGroups"
      [chipCycleIntervalMs]="4000"
      [activeChipId]="state.selectedChipId()"
      [openPickerOnChipSelect]="true"
      (presetSelected)="onPresetSelected($event)"
      (filesSelected)="onFilesSelected($event)"
      (filesRejected)="onFilesRejected($event)"
    />
  `,
})
export class AudioConverterLandingComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly store = inject(AudioFileStoreService);
  readonly state = inject(AudioConverterStateService);

  readonly content = AUDIO_CONVERTER_CONTENT;
  readonly limits = AUDIO_LIMITS;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'audio-converter' ? op : null;
  })();
  readonly heroHeadlines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : this.content.landing.heroHeadlines;

  constructor() {
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        untracked(() => {
          void this.handleIncomingFilesAndNavigate(pending);
        });
      }
    });

    effect(() => {
      const handoff = this.store.consumeHandoffFile();
      if (handoff) {
        untracked(() => {
          void this.handleIncomingFilesAndNavigate([handoff]);
        });
      }
    });

    effect(() => {
      const notice = this.store.deepLinkNotice();
      if (notice) {
        untracked(() => {
          const title = this.i18n?.t('audio-converter.audioConverterLanding.noAudioLoadedTitle') || 'No Audio Loaded';
          this.toast?.info(notice, title);
          this.store.clearDeepLinkNotice();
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

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'audio-converter') {
      applyOperationSeoTags(this.activeOperation);
      this.applyOperationPrefill(this.activeOperation.id, this.activeOperation.h1, this.activeOperation.prefill);
    }

    const handoff = this.store.consumeHandoffFile();
    if (handoff) {
      void this.handleIncomingFilesAndNavigate([handoff]);
    }
  }

  applyOperationPrefill(id: string, label: string, prefill: Record<string, unknown>): void {
    if (!prefill) return;
    this.state.applyPreset({
      id,
      label,
      payload: prefill as AudioHeroPresetChip['payload'],
    });
  }

  onPresetSelected(chip: PresetChipItem): void {
    this.store.clearDeepLinkNotice();
    this.state.applyPreset(chip as AudioHeroPresetChip);
  }

  onFilesSelected(files: File[]): void {
    this.store.clearDeepLinkNotice();
    if (files.length > 0) {
      void this.handleIncomingFilesAndNavigate(files);
    }
  }

  onFilesRejected(rejected: DropZoneRejectedFile[]): void {
    this.store.clearDeepLinkNotice();
    if (rejected.length > 0) {
      this.state.errorMessage.set(rejected[0].message);
    }
  }

  private async handleIncomingFilesAndNavigate(files: File[]): Promise<void> {
    const ok = await this.state.loadFiles(files, false);
    if (ok) {
      navigateToAudioScreen(this.router, 'audio-converter', 'input');
    }
  }
}
