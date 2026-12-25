// apps/tool-resume-builder/src/pages/resume-landing.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  ChipGridComponent,
  PresetChipItem,
  RotatingHeadingComponent,
  TsIconComponent,
  createAnimatedDisclosure,
} from '@acklet/tool-shell';
import {
  LANDING_CONFIG,
  ResumePresetPayload,
  buildLandingPresetChipGroups,
  getLandingHeadlines,
  resolveTemplateIdForOption,
} from '../config/landing-config.util';
import { ResumeStateService } from '../services/resume-state.service';

@Component({
  selector: 'app-resume-landing',
  standalone: true,
  imports: [CommonModule, RotatingHeadingComponent, ChipGridComponent, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tool-hero-root fill-viewport" aria-labelledby="resume-hero-heading">
      <!-- 1. Rotating Hero Headline with Blue Highlight -->
      <ts-rotating-heading
        headingId="resume-hero-heading"
        [lines]="headlines"
        [interval]="config.hero.headlineIntervalMs ?? 3600"
        class="hero-rotating-heading"
      />

      <!-- 2. Primary Pill CTA + Dropdown Options + Subtext -->
      <div class="hero-action-group">
        <div class="select-btn-anchor-wrapper" #dropdownContainer>
          <div class="hero-select-control-group">
            <button
              type="button"
              class="hero-select-btn"
              (click)="startBuilding()"
            >
              <ts-icon name="plus" [size]="16" tone="inherit" />
              <span>{{ config.hero.primaryButtonLabel }}</span>
            </button>

            <button
              type="button"
              class="hero-select-chevron-btn"
              aria-haspopup="menu"
              [attr.aria-expanded]="actionMenu.open()"
              aria-label="More resume starting options"
              (click)="toggleMenu($event)"
            >
              <ts-icon
                name="chevron-down"
                [size]="14"
                tone="inherit"
                class="hero-select-chevron"
                [class.is-rotated]="actionMenu.open()"
              />
            </button>
          </div>

          @if (actionMenu.rendered()) {
            <div
              class="source-vertical-menu"
              [class.is-closing]="actionMenu.closing()"
              role="menu"
              aria-label="Resume start options"
            >
              <button
                type="button"
                role="menuitem"
                class="menu-item-btn"
                style="--item-index: 0"
                (click)="startBlank()"
              >
                <span class="item-icon-circle">
                  <ts-icon name="file-plus" [size]="16" tone="inherit" />
                </span>
                <span class="item-label">{{ config.hero.blankOptionLabel }}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                class="menu-item-btn"
                style="--item-index: 1"
                (click)="trySample()"
              >
                <span class="item-icon-circle">
                  <ts-icon name="file-text" [size]="16" tone="inherit" />
                </span>
                <span class="item-label">{{ config.hero.sampleOptionLabel }}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                class="menu-item-btn"
                style="--item-index: 2"
                (click)="importExisting()"
              >
                <span class="item-icon-circle">
                  <ts-icon name="upload-cloud" [size]="16" tone="inherit" />
                </span>
                <span class="item-label">Import PDF / DOCX</span>
              </button>

              @if (hasExistingDraft()) {
                <button
                  type="button"
                  role="menuitem"
                  class="menu-item-btn"
                  style="--item-index: 3"
                  (click)="openPreview()"
                >
                  <span class="item-icon-circle">
                    <ts-icon name="scan-eye" [size]="16" tone="inherit" />
                  </span>
                  <span class="item-label">{{ config.hero.previewOptionLabel }}</span>
                </button>
              }
            </div>
          }
        </div>
      </div>

      <!-- 3. Popular Presets / Templates Grid (config-driven) -->
      @if (config.popularSection.visible && presetGroups.length > 0) {
        <ts-chip-grid
          [label]="config.popularSection.heading"
          [ariaLabel]="config.popularSection.ariaLabel || config.popularSection.heading"
          [groups]="presetGroups"
          [cycleIntervalMs]="config.popularSection.cycleIntervalMs ?? 4200"
          [activeChipId]="state.templateId()"
          (chipSelected)="onPresetSelected($event)"
        />
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tool-hero-root {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      padding: 40px 20px 36px;
      text-align: center;
      box-sizing: border-box;
    }

    .tool-hero-root.fill-viewport {
      min-height: calc(100dvh - 132px);
      padding: 24px 20px;
    }

    .hero-rotating-heading {
      margin-bottom: 24px;
      width: 100%;
    }

    .hero-action-group {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      width: 100%;
      margin-bottom: 28px;
      position: relative;
    }

    .select-btn-anchor-wrapper {
      position: relative;
      display: inline-flex;
    }

    .hero-select-control-group {
      position: relative;
      display: inline-flex;
      align-items: stretch;
      height: var(--tool-cta-height, 48px);
      border-radius: var(--tool-radius-pill, 999px);
      background: var(--tool-accent, var(--accent, #2563EB));
      color: var(--tool-accent-contrast, #FFFFFF);
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.32);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
      overflow: hidden;
    }

    .hero-select-control-group:hover {
      background: color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 88%, #000000);
      transform: translateY(-1px);
      box-shadow: 0 6px 20px rgba(37, 99, 235, 0.42);
    }

    .hero-select-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--ts-btn-gap, 8px);
      height: 100%;
      padding: 0 18px 0 24px;
      background: transparent;
      color: inherit;
      font-family: var(--tool-font-family, inherit);
      font-size: 15px;
      font-weight: 700;
      border: none;
      cursor: pointer;
      white-space: nowrap;
      outline: none;
    }

    .hero-select-chevron-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      min-width: 44px;
      height: 100%;
      border: none;
      border-left: 1px solid rgba(255, 255, 255, 0.22);
      background: transparent;
      color: inherit;
      cursor: pointer;
      outline: none;
      transition: background-color 150ms ease;
    }

    .hero-select-chevron-btn:hover {
      background: rgba(255, 255, 255, 0.12);
    }

    .hero-select-chevron {
      transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
    }

    .hero-select-chevron.is-rotated {
      transform: rotate(180deg);
    }

    .rb-landing-trust-footer {
      margin-top: 24px;
      font-size: 12px;
      line-height: 1.5;
      color: var(--text-2);
    }

    .source-vertical-menu {
      position: absolute;
      top: calc(100% + 8px);
      right: -8px;
      min-width: 224px;
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border-subtle, #E2E8F0);
      border-radius: 12px;
      padding: 6px;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
      z-index: 50;
      display: flex;
      flex-direction: column;
      gap: 2px;
      transform-origin: top right;
      animation: rbMenuIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .source-vertical-menu.is-closing {
      pointer-events: none;
      animation: rbMenuOut 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }

    :host-context([data-theme="dark"]) .source-vertical-menu {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
    }

    .menu-item-btn {
      min-height: 40px;
      width: 100%;
      display: flex;
      align-items: center;
      padding: 0 10px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text, #0F172A);
      cursor: pointer;
      gap: 10px;
      text-align: left;
      transition: background 150ms ease;
    }

    .menu-item-btn:hover {
      background: var(--surface-hover, #F1F5F9);
    }

    :host-context([data-theme="dark"]) .menu-item-btn {
      color: #F8FAFC;
    }

    :host-context([data-theme="dark"]) .menu-item-btn:hover {
      background: rgba(255, 255, 255, 0.08);
    }

    .item-icon-circle {
      width: 30px;
      height: 30px;
      border-radius: 9999px;
      background: var(--ts-surface-inset, #F8FAFC);
      color: var(--tool-accent, var(--accent, #2563EB));
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .item-icon-circle {
      background: #0F172A;
      color: #60A5FA;
    }

    .item-label {
      font-size: 13px;
      font-weight: 500;
      flex: 1;
    }

    .hero-subtitle {
      font-size: 13.5px;
      color: var(--text-2, #475569);
      margin: 4px 0 0;
      max-width: 860px;
      line-height: 1.45;
    }

    :host-context([data-theme="dark"]) .hero-subtitle {
      color: #CBD5E1;
    }

    @keyframes rbMenuIn {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes rbMenuOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
    }
  `],
})
export class ResumeLandingComponent {
  private readonly router = inject(Router);
  readonly state = inject(ResumeStateService);

  readonly dropdownContainer = viewChild<ElementRef<HTMLElement>>('dropdownContainer');
  readonly actionMenu = createAnimatedDisclosure(160);

  readonly config = LANDING_CONFIG;
  readonly headlines = getLandingHeadlines();
  readonly presetGroups = buildLandingPresetChipGroups(LANDING_CONFIG, 6);

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const container = this.dropdownContainer()?.nativeElement;
    if (container && !container.contains(event.target as Node)) {
      this.actionMenu.close();
    }
  }

  hasExistingDraft(): boolean {
    const d = this.state.resumeData();
    return Boolean(
      d.personal.fullName.trim() ||
        d.summary.trim() ||
        d.experience.length ||
        d.education.length ||
        d.skills.length
    );
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.actionMenu.toggle();
  }

  startBuilding(): void {
    this.actionMenu.close();
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  startBlank(): void {
    this.actionMenu.close();
    this.state.resetActiveDraft();
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  trySample(): void {
    this.actionMenu.close();
    this.state.loadSampleResume();
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  importExisting(): void {
    this.actionMenu.close();
    this.state.importPanelRequested.set(true);
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  openPreview(): void {
    this.actionMenu.close();
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
  }

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as ResumePresetPayload | undefined;
    this.state.setTemplate(payload?.templateId ?? resolveTemplateIdForOption(chip));
    if (payload?.accentId) {
      this.state.setAccent(payload.accentId);
    }
    if (payload?.suggestedRole && !this.state.resumeData().personal.targetRole.trim()) {
      this.state.updatePersonal('targetRole', payload.suggestedRole);
    }
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }
}
