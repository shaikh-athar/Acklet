// apps/tool-resume-checker/src/pages/checker-input.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  PresetChipItem,
  ToolHeroComponent,
  ToolI18nService,
} from '@acklet/tool-shell';
import { MAX_RESUME_FILE_BYTES } from '@acklet/shared/resume';
import {
  CHECKER_LANDING_CONFIG,
  CheckerPresetPayload,
  buildCheckerLandingChipGroups,
  getCheckerLandingHeadlines,
} from '../config/landing-config.util';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-checker-input',
  standalone: true,
  imports: [CommonModule, ToolHeroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-tool-hero
      headingId="resume-checker-hero-heading"
      [headlines]="headlines"
      [headlineIntervalMs]="config.hero.headlineIntervalMs ?? 3600"
      [fillViewport]="true"
      [subtext]="config.hero.subtext"
      [limitsText]="i18n.t('resumeChecker.input.dropLimits')"
      [showPrivacyBadge]="true"
      [privacyBadgeText]="config.hero.privacyNote || i18n.t('resumeChecker.privacyNote')"
      [selectButtonLabel]="config.hero.primaryButtonLabel"
      [selectButtonAriaLabel]="i18n.t('resumeChecker.input.dropAria')"
      [multiple]="false"
      acceptedFormats=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      [acceptedExtensions]="['pdf', 'docx']"
      [maxFileSizeBytes]="maxFileSizeBytes"
      [maxFiles]="1"
      [showDropOverlay]="false"
      [popularLabel]="config.popularSection.heading"
      [popularAriaLabel]="config.popularSection.ariaLabel || config.popularSection.heading"
      [chipGroups]="chipGroups"
      [chipCycleIntervalMs]="config.popularSection.cycleIntervalMs ?? 4200"
      [activeChipId]="activeChipId()"
      [openPickerOnChipSelect]="true"
      [externalError]="state.inputError()"
      (presetSelected)="onPresetSelected($event)"
      (filesSelected)="onFilesSelected($event)"
      (filesRejected)="onHeroRejected($event)"
    />
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
  `],
})
export class CheckerInputComponent {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly config = CHECKER_LANDING_CONFIG;
  readonly headlines = getCheckerLandingHeadlines();
  readonly chipGroups = buildCheckerLandingChipGroups();
  readonly maxFileSizeBytes = MAX_RESUME_FILE_BYTES;

  readonly activeChipId = signal<string>('us-check');

  onPresetSelected(chip: PresetChipItem): void {
    this.activeChipId.set(chip.id);
    const payload = chip.payload as CheckerPresetPayload | undefined;
    if (payload?.country) {
      this.state.setCountry(payload.country);
    }
    this.state.focusJdTabAfterAnalyze.set(Boolean(payload?.focusJd));
  }

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    const ok = await this.state.selectFile(files[0]);
    if (!ok) return;

    await this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'analyze'));
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const container = document.querySelector('.ts-main-scroll-container');
        if (container) container.scrollTop = 0;
      }, 30);
    }
  }

  onHeroRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected && rejected.length > 0) {
      this.state.inputError.set(rejected[0].message);
    }
  }
}
