// apps/tool-audio-trimmer/src/pages/audio-trimmer-landing.component.ts
import { Component, ChangeDetectionStrategy, OnInit, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  FileTransferService,
  PresetChipItem,
  TsErrorBannerComponent,
  ToolHeroComponent,
} from '@acklet/tool-shell';
import {
  AUDIO_LIMITS,
  AudioFileStoreService,
  AudioHeroPresetChip,
  navigateToAudioScreen,
} from '@acklet/audio';
import { AUDIO_TRIMMER_CONTENT } from '../config/audio-trimmer.content';
import { AudioTrimmerStateService } from '../services/audio-trimmer-state.service';
import { resolveActiveOperationFromLocation, applyOperationSeoTags } from '@acklet/shared';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-audio-trimmer-landing',
  standalone: true,
  imports: [ToolHeroComponent, TsErrorBannerComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.deepLinkNotice(); as notice) {
      <div style="max-width: 720px; margin: 12px auto 0; padding: 0 16px;">
        <ts-error-banner
          variant="info"
          [title]="'audio-trimmer.audioTrimmerLanding.noAudioLoadedTitle' | transloco"
          [message]="notice"
          (dismiss)="store.clearDeepLinkNotice()"
        />
      </div>
    }
    <ts-tool-hero
      headingId="audio-trimmer-hero-heading"
      [headlines]="heroHeadlines"
      [headlineIntervalMs]="activeOperation ? 0 : 4000"
      [fillViewport]="true"
      [subtext]="content.landing.subtext"
      [showPrivacyBadge]="false"
      [selectButtonLabel]="content.landing.selectButtonLabel"
      [selectButtonAriaLabel]="content.landing.selectButtonAriaLabel"
      [multiple]="false"
      [acceptedFormats]="limits.acceptedFormatsAttr"
      [acceptedExtensions]="limits.acceptedExtensions"
      [acceptedMimeTypes]="limits.acceptedMimeTypes"
      [maxFileSizeBytes]="limits.maxFileSizeBytes"
      [maxFiles]="1"
      [showDropOverlay]="false"
      [popularLabel]="content.landing.popularLabel"
      [popularAriaLabel]="content.landing.popularAriaLabel"
      [chipGroups]="content.landing.popularChipGroups"
      [chipCycleIntervalMs]="4000"
      [activeChipId]="state.selectedChipId()"
      [openPickerOnChipSelect]="true"
      [externalError]="state.errorMessage()"
      (presetSelected)="onPresetSelected($event)"
      (filesSelected)="onFilesSelected($event)"
      (filesRejected)="onFilesRejected($event)"
    />
  `,
})
export class AudioTrimmerLandingComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService);
  readonly store = inject(AudioFileStoreService);
  readonly state = inject(AudioTrimmerStateService);

  readonly content = AUDIO_TRIMMER_CONTENT;
  readonly limits = AUDIO_LIMITS;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'audio-trimmer' ? op : null;
  })();
  readonly heroHeadlines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : this.content.landing.heroHeadlines;

  constructor() {
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        untracked(() => {
          void this.handleIncomingAndNavigate(pending[0]);
        });
      }
    });

    effect(() => {
      const handoff = this.store.consumeHandoffFile();
      if (handoff) {
        untracked(() => {
          void this.handleIncomingAndNavigate(handoff);
        });
      }
    });
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'audio-trimmer') {
      applyOperationSeoTags(this.activeOperation);
      this.applyOperationPrefill(this.activeOperation.id, this.activeOperation.h1, this.activeOperation.prefill);
    }

    const handoff = this.store.consumeHandoffFile();
    if (handoff) {
      void this.handleIncomingAndNavigate(handoff);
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
      void this.handleIncomingAndNavigate(files[0]);
    }
  }

  onFilesRejected(rejected: DropZoneRejectedFile[]): void {
    this.store.clearDeepLinkNotice();
    if (rejected.length > 0) {
      this.state.errorMessage.set(rejected[0].message);
    }
  }

  private async handleIncomingAndNavigate(file: File): Promise<void> {
    const ok = await this.state.loadFile(file);
    if (ok) {
      navigateToAudioScreen(this.router, 'audio-trimmer', 'input');
    }
  }
}
