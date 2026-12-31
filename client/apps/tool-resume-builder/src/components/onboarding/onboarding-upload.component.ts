// apps/tool-resume-builder/src/components/onboarding/onboarding-upload.component.ts
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  DropZoneDirective,
  DropZoneRejectedFile,
  HlmButtonImports,
  TsErrorBannerComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import { MAX_RESUME_FILE_BYTES, type CountryCode } from '@acklet/shared/resume';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';
import { ResumeStateService } from '../../services/resume-state.service';

@Component({
  selector: 'app-onboarding-upload',
  standalone: true,
  imports: [
    CommonModule,
    AdaptiveDropdownComponent,
    DropZoneDirective,
    HlmButtonImports,
    TsErrorBannerComponent,
    TsIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-step-wrap">
      <h1 tabindex="-1" class="rb-step-headline">Upload your resume</h1>
      <p class="rb-step-subline">
        Drop a PDF or DOCX resume to see your ATS score, match your target role, and pick a layout.
      </p>

      @if (isAnalyzing()) {
        <!-- Skeleton pulse state during real parsing (opacity 0.4 -> 1, 1.2s loop) -->
        <section class="rb-onboard-card rb-skeleton-card" aria-live="polite" aria-busy="true">
          <div class="rb-skel-pulse">
            <div class="rb-skel-ring"></div>
            <div class="rb-skel-line rb-skel-lg"></div>
            <div class="rb-skel-line rb-skel-md"></div>
            <div class="rb-skel-bars">
              <div class="rb-skel-bar"></div>
              <div class="rb-skel-bar"></div>
              <div class="rb-skel-bar"></div>
            </div>
          </div>

          <p class="rb-parse-step-label">
            <ts-icon name="loader" [size]="15" class="rb-spin" />
            <span>{{ onboarding.parseStepLabel() }}</span>
          </p>
        </section>
      } @else {
        <section
          class="rb-onboard-card rb-upload-card"
          tsDropZone
          [acceptedExtensions]="['pdf', 'docx']"
          [maxFileSizeBytes]="maxFileSizeBytes"
          [maxFiles]="1"
          (dragActiveChange)="dragActive.set($event)"
          (filesAccepted)="onFilesSelected($event)"
          (filesRejected)="onFilesRejected($event)"
          [class.is-dragover]="dragActive()"
        >
          <input
            #fileInput
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            class="rb-sr-only"
            (change)="onFileInputChange($event)"
          />

          <div class="rb-country-bar">
            <span class="rb-country-caption">Target country:</span>
            <ts-adaptive-dropdown
              [(isOpen)]="countryOpen"
              ariaLabel="Target country"
              align="left"
              menuWidth="220px"
            >
              <button
                trigger
                type="button"
                class="rb-country-pill"
                aria-haspopup="listbox"
                [attr.aria-expanded]="countryOpen()"
              >
                <ts-icon name="globe" [size]="14" />
                <span>{{ onboarding.countryRule().name }}</span>
                <ts-icon name="chevron-down" [size]="13" />
              </button>

              <div class="rb-country-menu" role="listbox" aria-label="Target country">
                @for (opt of onboarding.countryOptions; track opt.code) {
                  <button
                    type="button"
                    role="option"
                    class="rb-country-opt"
                    [class.is-active]="onboarding.country() === opt.code"
                    [attr.aria-selected]="onboarding.country() === opt.code"
                    (click)="selectCountry(opt.code)"
                  >
                    <span>{{ opt.label }}</span>
                    @if (onboarding.country() === opt.code) {
                      <ts-icon name="check" [size]="14" />
                    }
                  </button>
                }
              </div>
            </ts-adaptive-dropdown>
          </div>

          <button type="button" class="rb-drop-surface" (click)="fileInput.click()">
            <span class="rb-drop-icon">
              <ts-icon name="upload-cloud" [size]="28" />
            </span>
            <strong class="rb-drop-title">Drop your PDF or DOCX here</strong>
            <span class="rb-drop-meta">Max 5 MB · Stays 100% in your browser</span>
          </button>

          @if (onboarding.parseError(); as err) {
            <ts-error-banner
              variant="error"
              [message]="err"
              [showErrorReport]="false"
              (dismiss)="onboarding.parseError.set(null)"
            />
          }
        </section>

        <div class="rb-primary-action-wrap">
          <button type="button" hlmBtn size="lg" class="rb-cta-primary" (click)="fileInput.click()">
            Choose PDF or DOCX
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-step-wrap {
      width: 100%;
      max-width: 520px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 14px;
    }

    .rb-step-headline {
      margin: 0;
      font-size: clamp(26px, 4vw, 34px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rb-step-subline {
      margin: 0;
      font-size: 14.5px;
      line-height: 1.5;
      color: var(--text-2, #475569);
      max-width: 440px;
    }

    .rb-onboard-card {
      width: 100%;
      padding: 22px;
      border-radius: 22px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 18px 44px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      gap: 14px;
      box-sizing: border-box;
      transition: transform 200ms ease, opacity 200ms ease, border-color 200ms ease;
    }

    :host-context([data-theme="dark"]) .rb-onboard-card {
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.42);
    }

    .rb-upload-card.is-dragover {
      border-color: var(--accent, #2563eb);
      transform: scale(1.01);
    }

    .rb-country-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
    }

    .rb-country-caption {
      font-weight: 600;
      color: var(--text-2, #475569);
    }

    .rb-country-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--border-strong, rgba(15, 23, 42, 0.16));
      background: var(--ts-surface-inset, #f8fafc);
      color: var(--text, #111827);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .rb-country-menu {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 6px;
      min-width: 210px;
    }

    .rb-country-opt {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: var(--text, #111827);
      font-size: 13px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
    }

    .rb-country-opt:hover,
    .rb-country-opt.is-active {
      background: var(--accent-soft, rgba(37, 99, 235, 0.1));
      color: var(--accent-strong, #1d4ed8);
    }

    .rb-drop-surface {
      width: 100%;
      padding: 30px 16px;
      border-radius: 16px;
      border: 2px dashed var(--border-strong, rgba(15, 23, 42, 0.2));
      background: var(--ts-surface-inset, #f8fafc);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      color: inherit;
      transition: border-color 180ms ease, background-color 180ms ease;
    }

    :host-context([data-theme="dark"]) .rb-drop-surface {
      background: rgba(255, 255, 255, 0.03);
    }

    .rb-drop-surface:hover {
      border-color: var(--accent, #2563eb);
    }

    .rb-drop-icon {
      width: 52px;
      height: 52px;
      border-radius: 14px;
      background: var(--accent-soft, rgba(37, 99, 235, 0.12));
      color: var(--accent, #2563eb);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rb-drop-title {
      font-size: 15.5px;
      font-weight: 700;
      color: var(--text, #111827);
    }

    .rb-drop-meta {
      font-size: 12.5px;
      color: var(--text-2, #64748b);
    }

    .rb-skeleton-card {
      padding: 32px 24px;
      align-items: center;
    }

    .rb-skel-pulse {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      animation: rbSkelPulse 1.2s ease-in-out infinite;
    }

    .rb-skel-ring {
      width: 84px;
      height: 84px;
      border-radius: 999px;
      border: 8px solid rgba(148, 163, 184, 0.28);
    }

    .rb-skel-line {
      height: 12px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.3);
    }

    .rb-skel-lg { width: 58%; }
    .rb-skel-md { width: 42%; }

    .rb-skel-bars {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 8px;
    }

    .rb-skel-bar {
      width: 100%;
      height: 10px;
      border-radius: 999px;
      background: rgba(148, 163, 184, 0.25);
    }

    .rb-parse-step-label {
      margin: 6px 0 0;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      font-weight: 600;
      color: var(--text, #111827);
    }

    .rb-spin {
      animation: rbSpin 1s linear infinite;
    }

    .rb-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
      margin-top: 4px;
    }

    .rb-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 48px;
    }

    .rb-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      pointer-events: none;
    }

    @keyframes rbSkelPulse {
      0%, 100% { opacity: 0.4; }
      50% { opacity: 1; }
    }

    @keyframes rbSpin {
      to { transform: rotate(360deg); }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-skel-pulse,
      .rb-spin {
        animation: none !important;
      }

      .rb-onboard-card,
      .rb-cta-primary {
        transition: none !important;
      }
    }
  `],
})
export class OnboardingUploadComponent implements OnInit {
  readonly onboarding = inject(ResumeOnboardingService);
  private readonly state = inject(ResumeStateService);
  private readonly router = inject(Router);

  readonly maxFileSizeBytes = MAX_RESUME_FILE_BYTES;
  readonly dragActive = signal(false);
  readonly countryOpen = signal(false);

  isAnalyzing(): boolean {
    const s = this.onboarding.parseStage();
    return s === 'reading' || s === 'sections' || s === 'format';
  }

  ngOnInit(): void {
    const pending = this.state.consumePendingImportFile();
    if (pending) {
      void this.handleFile(pending);
    }
  }

  selectCountry(code: CountryCode): void {
    this.onboarding.setCountry(code);
    this.countryOpen.set(false);
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (file) {
      void this.handleFile(file);
    }
    if (input) input.value = '';
  }

  onFilesSelected(files: File[]): void {
    if (files && files.length > 0) {
      void this.handleFile(files[0]);
    }
  }

  onFilesRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected && rejected.length > 0) {
      this.onboarding.parseError.set(rejected[0].message);
    }
  }

  private async handleFile(file: File): Promise<void> {
    const ok = await this.onboarding.runUploadAndParse(file);
    if (ok) {
      await this.router.navigateByUrl(this.onboarding.startUrl('score'));
    }
  }
}
