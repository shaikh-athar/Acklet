// apps/tool-resume-checker/src/pages/checker-input.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  DropZoneDirective,
  DropZoneRejectedFile,
  HlmButtonImports,
  PresetChipItem,
  ToolHeroComponent,
  ToolI18nService,
  TsErrorBannerComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import { MAX_RESUME_FILE_BYTES, type CountryCode } from '@acklet/shared/resume';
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
  imports: [
    CommonModule,
    AdaptiveDropdownComponent,
    DropZoneDirective,
    HlmButtonImports,
    ToolHeroComponent,
    TsErrorBannerComponent,
    TsIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!state.selectedFile()) {
      <!-- SCREEN 1A: Hero Landing (mirrors Resume Builder & Translate Files) -->
      <ts-tool-hero
        headingId="resume-checker-hero-heading"
        [headlines]="headlines"
        [headlineIntervalMs]="config.hero.headlineIntervalMs ?? 3600"
        [fillViewport]="true"
        [subtext]="config.hero.subtext"
        [limitsText]="i18n.t('resumeChecker.input.dropLimits')"
        [showPrivacyBadge]="true"
        [privacyBadgeText]="config.hero.privacyNote"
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
    } @else {
      <!-- SCREEN 1B: Post-Upload Context (Country & Optional Job Description) -->
      <div class="rc-input-page">
        <header class="rc-input-header">
          <h1 tabindex="-1" class="rc-title">{{ i18n.t('resumeChecker.appTitle') }}</h1>
          <p class="rc-subtitle">{{ i18n.t('resumeChecker.appSubtitle') }}</p>
        </header>

        <section
          class="rc-input-card"
          tsDropZone
          [acceptedExtensions]="['pdf', 'docx']"
          [maxFileSizeBytes]="maxFileSizeBytes"
          [maxFiles]="1"
          (filesAccepted)="onFilesSelected($event)"
          (filesRejected)="onHeroRejected($event)"
          [attr.aria-label]="i18n.t('resumeChecker.appTitle')"
        >
          <input
            #replaceFileInput
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            class="rc-sr-only"
            (change)="onReplaceFile($event)"
          />

          @if (state.selectedFile(); as file) {
            <div class="rc-selected-file" role="status" aria-live="polite">
              <div class="rc-file-meta">
                <span class="rc-file-icon">
                  <ts-icon name="file-check" [size]="18" />
                </span>
                <div class="rc-file-copy">
                  <strong class="rc-file-name">{{ file.name }}</strong>
                  <span class="rc-file-size">
                    {{ formatBytes(file.size) }} · {{ state.selectedFileType()?.toUpperCase() }}
                  </span>
                </div>
              </div>
              <div class="rc-file-actions">
                <button
                  type="button"
                  hlmBtn
                  variant="outline"
                  size="sm"
                  (click)="replaceFileInput.click()"
                >
                  <ts-icon name="upload" [size]="14" />
                  <span>{{ i18n.t('resumeChecker.input.dropButton') }}</span>
                </button>
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="sm"
                  (click)="state.clearFile()"
                >
                  <ts-icon name="x" [size]="15" />
                  <span>{{ i18n.t('resumeChecker.input.removeFile') }}</span>
                </button>
              </div>
            </div>
          }

          @if (state.inputError(); as err) {
            <ts-error-banner
              variant="error"
              [message]="err"
              [showErrorReport]="false"
              (dismiss)="state.inputError.set(null)"
            />
          }

          <div class="rc-options-grid">
            <div class="rc-field">
              <label class="rc-label" for="rc-country-trigger">
                {{ i18n.t('resumeChecker.input.countryLabel') }}
              </label>
              <ts-adaptive-dropdown
                [(isOpen)]="countryMenuOpen"
                [ariaLabel]="i18n.t('resumeChecker.input.countryAria')"
                align="left"
                menuWidth="260px"
                class="rc-full-dropdown"
              >
                <button
                  trigger
                  id="rc-country-trigger"
                  type="button"
                  class="rc-select-trigger rc-interactive"
                  aria-haspopup="listbox"
                  [attr.aria-expanded]="countryMenuOpen()"
                >
                  <span>{{ selectedCountryLabel() }}</span>
                  <ts-icon name="chevron-down" [size]="15" />
                </button>

                <div class="rc-menu-list" role="listbox" [attr.aria-label]="i18n.t('resumeChecker.input.countryAria')">
                  @for (opt of state.countryOptions; track opt.code) {
                    <button
                      type="button"
                      role="option"
                      class="rc-menu-option"
                      [class.is-active]="state.selectedCountry() === opt.code"
                      [attr.aria-selected]="state.selectedCountry() === opt.code"
                      (click)="pickCountry(opt.code)"
                    >
                      <span>{{ opt.label }}</span>
                      @if (state.selectedCountry() === opt.code) {
                        <ts-icon name="check" [size]="14" />
                      }
                    </button>
                  }
                </div>
              </ts-adaptive-dropdown>
            </div>

            <div class="rc-field">
              <label class="rc-label" for="rc-jd-textarea">
                {{ i18n.t('resumeChecker.input.jdLabel') }}
              </label>
              <textarea
                #jdTextarea
                id="rc-jd-textarea"
                class="rc-textarea"
                rows="4"
                [value]="state.jobDescription()"
                [placeholder]="i18n.t('resumeChecker.input.jdPlaceholder')"
                (input)="state.setJobDescription($any($event.target).value)"
              ></textarea>
              <p class="rc-field-hint">{{ i18n.t('resumeChecker.input.jdHint') }}</p>
            </div>
          </div>

          <div class="rc-input-footer">
            <div class="rc-privacy-note">
              <ts-icon name="lock" [size]="14" />
              <span>{{ i18n.t('resumeChecker.privacyNote') }}</span>
            </div>

            <button
              type="button"
              hlmBtn
              size="lg"
              [disabled]="!state.selectedFile() || starting()"
              (click)="startCheck()"
            >
              <ts-icon name="shield-check" [size]="17" />
              <span>
                {{ starting() ? i18n.t('resumeChecker.input.checkingButton') : i18n.t('resumeChecker.input.checkButton') }}
              </span>
            </button>
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-input-page {
      max-width: 760px;
      margin: 0 auto;
      padding: 20px 4px 32px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .rc-input-header {
      display: flex;
      flex-direction: column;
      gap: 6px;
      text-align: center;
    }

    .rc-title {
      margin: 0;
      font-size: var(--ts-type-page-title-size, 28px);
      line-height: var(--ts-type-page-title-lh, 34px);
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
      outline: none;
    }

    .rc-subtitle {
      margin: 0;
      font-size: var(--ts-type-description-size, 15px);
      line-height: var(--ts-type-description-lh, 24px);
      color: var(--text-2);
    }

    .rc-input-card {
      padding: 22px;
      border-radius: var(--ts-radius-card, 20px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: var(--shell-card-shadow);
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .rc-selected-file {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--accent-border);
      background: var(--accent-soft);
    }

    .rc-file-meta {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .rc-file-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .rc-file-icon {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--accent);
      color: var(--accent-ink);
      flex-shrink: 0;
    }

    .rc-file-copy {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .rc-file-name {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .rc-file-size {
      font-size: 12px;
      color: var(--text-2);
    }

    .rc-options-grid {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .rc-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rc-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }

    .rc-field-hint {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
    }

    .rc-select-trigger {
      width: 100%;
      height: 42px;
      padding: 0 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border-strong, rgba(15, 23, 42, 0.22));
      background: var(--ts-surface-raised, var(--surface));
      color: var(--text);
      font-family: var(--ts-font-sans);
      font-size: 14px;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .rc-select-trigger {
      background: var(--surface-input, #202530);
      border-color: var(--border-strong, #303744);
    }

    :host ::ng-deep ts-adaptive-dropdown.rc-full-dropdown,
    :host ::ng-deep ts-adaptive-dropdown.rc-full-dropdown .dropdown-trigger-wrapper {
      display: block !important;
      width: 100% !important;
    }

    :host ::ng-deep ts-adaptive-dropdown.rc-full-dropdown .desktop-popover {
      width: 100% !important;
      min-width: 100% !important;
      z-index: 180 !important;
    }

    .rc-input-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }

    .rc-privacy-note {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      color: var(--text-2);
    }
  `],
})
export class CheckerInputComponent {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly jdTextarea = viewChild<ElementRef<HTMLTextAreaElement>>('jdTextarea');

  readonly config = CHECKER_LANDING_CONFIG;
  readonly headlines = getCheckerLandingHeadlines();
  readonly chipGroups = buildCheckerLandingChipGroups();
  readonly maxFileSizeBytes = MAX_RESUME_FILE_BYTES;

  readonly activeChipId = signal<string>('us-check');
  readonly focusJdAfterUpload = signal<boolean>(false);
  readonly countryMenuOpen = signal(false);
  readonly starting = signal(false);

  readonly selectedCountryLabel = computed(() => {
    const code = this.state.selectedCountry();
    return this.state.countryOptions.find((o) => o.code === code)?.label ?? 'United States (US)';
  });

  onPresetSelected(chip: PresetChipItem): void {
    this.activeChipId.set(chip.id);
    const payload = chip.payload as CheckerPresetPayload | undefined;
    if (payload?.country) {
      this.state.setCountry(payload.country);
    }
    this.focusJdAfterUpload.set(Boolean(payload?.focusJd));
  }

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;
    const ok = await this.state.selectFile(files[0]);
    if (ok) {
      if (typeof document !== 'undefined') {
        setTimeout(() => {
          const container = document.querySelector('.ts-main-scroll-container');
          if (container) container.scrollTop = 0;
          if (this.focusJdAfterUpload()) {
            this.jdTextarea()?.nativeElement.focus();
            this.focusJdAfterUpload.set(false);
          }
        }, 30);
      }
    }
  }

  onHeroRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected && rejected.length > 0) {
      this.state.inputError.set(rejected[0].message);
    }
  }

  async onReplaceFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (file) {
      await this.state.selectFile(file);
    }
    if (input) input.value = '';
  }

  pickCountry(code: CountryCode): void {
    this.state.setCountry(code);
    this.countryMenuOpen.set(false);
  }

  formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  async startCheck(): Promise<void> {
    if (!this.state.selectedFile() || this.starting()) return;
    this.starting.set(true);
    try {
      await this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'analyze'));
    } finally {
      this.starting.set(false);
    }
  }
}
