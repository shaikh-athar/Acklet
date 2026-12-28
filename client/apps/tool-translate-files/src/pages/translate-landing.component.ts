import { Component, ChangeDetectionStrategy, OnInit, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  FileTransferService,
  PresetChipItem,
  ToolHeroComponent,
  ToolI18nService,
} from '@acklet/tool-shell';
import { SUPPORTED_TRANSLATE_EXTENSIONS } from '../utils/file-precheck.util';
import { buildLandingChipGroups, DynamicPresetChip } from '../utils/language-registry.util';
import { TRANSLATE_FILES_CONTENT } from '../config/translate-files.content';
import { TranslateStateService } from '../services/translate-state.service';

@Component({
  selector: 'app-translate-landing',
  standalone: true,
  imports: [CommonModule, ToolHeroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-tool-hero
      headingId="translate-files-hero-heading"
      [headlines]="content.landing.heroHeadlines"
      [headlineIntervalMs]="3800"
      [fillViewport]="true"
      [subtext]="i18n.t('translateFiles.subtext')"
      [showPrivacyBadge]="false"
      [selectButtonLabel]="i18n.t('translateFiles.selectFiles')"
      [selectButtonAriaLabel]="i18n.t('translateFiles.selectFilesAria')"
      [multiple]="false"
      [acceptedFormats]="acceptedFormatsAttr"
      [acceptedExtensions]="acceptedExtensions"
      [maxFileSizeBytes]="state.limits().maxFileSizeBytes"
      [maxFiles]="1"
      [showDropOverlay]="false"
      [popularLabel]="i18n.t('translateFiles.popularLabel')"
      [popularAriaLabel]="i18n.t('translateFiles.popularAria')"
      [chipGroups]="popularChipGroups()"
      [chipCycleIntervalMs]="4200"
      [activeChipId]="activePresetId()"
      [openPickerOnChipSelect]="true"
      [externalError]="state.errorMessage()"
      (presetSelected)="onPresetSelected($event)"
      (filesSelected)="onFilesSelected($event)"
      (filesRejected)="onFilesRejected($event)"
    />
  `,
})
export class TranslateLandingComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  readonly i18n = inject(ToolI18nService);
  readonly state = inject(TranslateStateService);
  readonly content = TRANSLATE_FILES_CONTENT;

  readonly acceptedExtensions = [...SUPPORTED_TRANSLATE_EXTENSIONS];
  readonly acceptedFormatsAttr = SUPPORTED_TRANSLATE_EXTENSIONS.map((ext) => '.' + ext).join(',');
  readonly popularChipGroups = computed(() => buildLandingChipGroups(this.state.languages(), 6));

  ngOnInit(): void {
    this.state.loadCapabilities();
    const pending = this.fileTransfer?.consumePendingFiles() ?? [];
    if (pending.length > 0) {
      void this.handleFilesAndNavigate(pending);
    }
  }

  activePresetId(): string | null {
    const target = this.state.targetLanguage();
    return target ? `to-${target}` : null;
  }

  onPresetSelected(chip: PresetChipItem): void {
    const typed = chip as DynamicPresetChip;
    if (typed?.targetLang) {
      this.state.selectTargetLanguage(typed.targetLang);
    }
  }

  onFilesSelected(files: File[]): void {
    if (files.length === 0) return;
    void this.handleFilesAndNavigate(files);
  }

  onFilesRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.state.errorMessage.set(rejected[0].message);
    }
  }

  private async handleFilesAndNavigate(files: File[]): Promise<void> {
    await this.state.addFiles(files);
    if (this.state.files().length > 0) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
    }
  }
}
