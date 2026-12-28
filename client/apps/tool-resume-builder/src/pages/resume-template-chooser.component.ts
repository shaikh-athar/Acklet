// apps/tool-resume-builder/src/pages/resume-template-chooser.component.ts
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HlmButtonImports, ToastService, TsIconComponent } from '@acklet/tool-shell';
import { COUNTRY_OPTIONS } from '../config/country-rules.config';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import { RESUME_ACCENTS } from '../config/templates.config';
import type {
  CountryCode,
  ResumeAccentId,
  ResumeTemplateId,
} from '../models/resume.models';
import { ResumeTemplateGalleryComponent } from '../components/resume-template-gallery.component';
import { ResumeStateService } from '../services/resume-state.service';

@Component({
  selector: 'app-resume-template-chooser',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    TsIconComponent,
    ResumeTemplateGalleryComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-chooser-shell">
      <header class="rb-chooser-header">
        <div class="rb-chooser-left">
          <button type="button" hlmBtn variant="ghost" size="sm" (click)="goHome()">
            <ts-icon name="arrow-left" [size]="15" tone="inherit" />
            Home
          </button>
          <div>
            <h1 id="resume-template-chooser-heading" class="rb-page-title">
              Choose your resume template
            </h1>
            <p class="rb-sub-line">
              Pick a layout to start. You will see it live while filling details and can switch anytime in Preview.
            </p>
          </div>
        </div>

        <div class="rb-chooser-right">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            (click)="goImport()"
          >
            <ts-icon name="upload-cloud" [size]="14" tone="inherit" />
            Import PDF / DOCX
          </button>
          <button
            type="button"
            hlmBtn
            size="sm"
            data-testid="template-chooser-continue-btn"
            (click)="continueWithSelected()"
          >
            Continue with {{ state.templateSpec().name }}
            <ts-icon name="arrow-right" [size]="14" tone="inherit" />
          </button>
        </div>
      </header>

      <!-- QUICK COUNTRY & COLOUR BAR -->
      <section class="rb-chooser-prefs" aria-label="Resume defaults">
        <div class="rb-pref-group">
          <span class="rb-pref-label">Target country</span>
          <div class="rb-pref-pills" role="group" aria-label="Select target country">
            @for (c of countries; track c.code) {
              <button
                type="button"
                class="rb-pref-pill"
                [class.is-active]="state.country() === c.code"
                (click)="setCountry(c.code)"
              >
                {{ c.name }}
              </button>
            }
          </div>
        </div>

        <div class="rb-pref-group">
          <span class="rb-pref-label">Accent colour</span>
          <div class="rb-pref-pills" role="group" aria-label="Select accent colour">
            @for (accent of accents; track accent.id) {
              <button
                type="button"
                class="rb-color-chip"
                [class.is-active]="state.accentId() === accent.id"
                [style.--dot]="accent.hex"
                (click)="setAccent(accent.id)"
              >
                <span class="rb-chip-dot"></span>
                <span>{{ accent.label }}</span>
              </button>
            }
          </div>
        </div>
      </section>

      <!-- FULL TEMPLATE GALLERY (LIVE HTML THUMBNAILS) -->
      <app-resume-template-gallery
        [hideHeader]="true"
        actionLabel="Use &amp; continue"
        activeLabel="Selected · Continue"
        (templateApplied)="onTemplateChosen($event)"
      />
    </div>
  `,
  styles: [
    RESUME_SHARED_STYLES,
    `
      :host {
        display: block;
        width: 100%;
      }

      .rb-chooser-shell {
        width: 100%;
        max-width: 1240px;
        margin: 0 auto;
        padding: var(--ts-space-16, 16px) var(--ts-space-16, 16px) var(--ts-space-40, 40px);
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-16, 16px);
      }

      .rb-chooser-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .rb-chooser-left {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        min-width: 0;
      }

      .rb-page-title {
        margin: 0;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: -0.02em;
        color: var(--text);
      }

      .rb-sub-line {
        margin: 3px 0 0;
        font-size: 13px;
        color: var(--text-2);
      }

      .rb-chooser-right {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .rb-chooser-prefs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        padding: 12px 14px;
        border-radius: var(--ts-radius-card, 16px);
        border: 1px solid var(--border);
        background: var(--shell-card, var(--surface));
      }

      .rb-pref-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .rb-pref-label {
        font-size: 11.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--text-2);
      }

      .rb-pref-pills {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .rb-pref-pill,
      .rb-color-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 10px;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: var(--ts-surface-inset, var(--surface-2));
        color: var(--text);
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 150ms ease, background 150ms ease;
      }

      .rb-pref-pill.is-active,
      .rb-color-chip.is-active {
        border-color: var(--accent);
        background: color-mix(in srgb, var(--accent) 12%, transparent);
        color: var(--text);
      }

      .rb-chip-dot {
        width: 10px;
        height: 10px;
        border-radius: 999px;
        background: var(--dot);
        flex-shrink: 0;
      }
    `,
  ],
})
export class ResumeTemplateChooserComponent {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  readonly state = inject(ResumeStateService);

  readonly countries = COUNTRY_OPTIONS.filter((c) => c.code !== 'OTHER');
  readonly accents = RESUME_ACCENTS;

  setCountry(code: CountryCode): void {
    this.state.setCountry(code);
  }

  setAccent(id: ResumeAccentId): void {
    this.state.setAccent(id);
  }

  onTemplateChosen(_id: ResumeTemplateId): void {
    this.toast?.success(`Selected ${this.state.templateSpec().name} template.`);
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  continueWithSelected(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  goImport(): void {
    this.state.importPanelRequested.set(true);
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  goHome(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }
}
