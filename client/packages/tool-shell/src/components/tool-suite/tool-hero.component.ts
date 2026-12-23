// packages/tool-shell/src/components/tool-suite/tool-hero.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../icon/ts-icon.component';
import { ToolMappedIconComponent } from '@acklet/icons';
import { CLOUD_BRAND_ICONS } from '../icon/cloud-brand-icons';
import { CloudDropboxService } from '../../services/cloud-dropbox.service';
import { CloudGoogleDriveService } from '../../services/cloud-google-drive.service';
import { CloudOneDriveService } from '../../services/cloud-onedrive.service';
import { CloudClipboardService } from '../../services/cloud-clipboard.service';
import { CloudProviderId, UnifiedCloudAccount } from '../../services/cloud-accept-filter';
import { TsCloudSourceItemComponent } from '../cloud/ts-cloud-source-item.component';
import {
  DropZoneDirective,
  DropZoneRejectedFile,
  validateDropZoneFiles
} from '../../directives/drop-zone.directive';
import { HeroLine, RotatingHeadingComponent } from './rotating-heading.component';
import { ChipGridComponent, PresetChipItem } from './chip-grid.component';
import { createAnimatedDisclosure } from '../../utils/menu-motion';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
export interface HeroSourceOption {
  id: string;
  label: string;
  ariaLabel?: string;
  tooltip?: string;
  icon: string;
  logo?: string;
  isConfigured: boolean;
}

export const DEFAULT_HERO_SOURCES: HeroSourceOption[] = [
  {
    id: 'device',
    label: 'This device',
    ariaLabel: 'Upload from this device',
    tooltip: 'Choose files from this device',
    icon: 'monitor-smartphone',
    isConfigured: true
  },
  {
    id: 'drive',
    label: 'Google Drive',
    ariaLabel: 'Add from Google Drive',
    tooltip: 'Coming soon',
    logo: CLOUD_BRAND_ICONS.googleDrive,
    icon: 'google-drive',
    isConfigured: false
  },
  {
    id: 'dropbox',
    label: 'Dropbox',
    ariaLabel: 'Add from Dropbox',
    tooltip: 'Coming soon',
    logo: CLOUD_BRAND_ICONS.dropbox,
    icon: 'dropbox',
    isConfigured: false
  },
  {
    id: 'clipboard',
    label: 'Clipboard',
    ariaLabel: 'Import from clipboard',
    tooltip: 'Import from Acklet Clipboard or device clipboard',
    icon: 'clipboard-paste',
    isConfigured: true
  }
];

@Component({
  selector: 'ts-tool-hero, app-tool-hero',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    ToolMappedIconComponent,
    TsCloudSourceItemComponent,
    DropZoneDirective,
    RotatingHeadingComponent,
    ChipGridComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="tool-hero-root"
      [class.is-drag-over]="showDropOverlay() && isDragActive()"
      [class.fill-viewport]="fillViewport()"
      tsDropZone
      [acceptPaste]="true"
      [acceptedExtensions]="acceptedExtensions()"
      [acceptedMimeTypes]="acceptedMimeTypes()"
      [maxFileSizeBytes]="maxFileSizeBytes()"
      [maxFiles]="maxFiles()"
      (dragActiveChange)="onDragActiveChange($event)"
      (filesAccepted)="onFilesAccepted($event)"
      (filesRejected)="onFilesRejected($event)"
    >
      <input
        #fileInput
        type="file"
        [multiple]="multiple()"
        [accept]="acceptedFormats()"
        class="hidden-file-input"
        (change)="onFileInputChange($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      <!-- Clear Drop Overlay on Drag -->
      @if (showDropOverlay() && isDragActive()) {
        <div class="hero-drop-overlay" aria-hidden="true">
          <div class="hero-drop-overlay-box">
            <ts-icon name="upload-cloud" [size]="36" class="drop-overlay-icon" />
            <span class="drop-overlay-text">{{ resolvedDropOverlayText() }}</span>
          </div>
        </div>
      }

      <!-- 1. Hero Heading with Accent Word(s) -->
      <ts-rotating-heading
        [headingId]="headingId()"
        [lines]="resolvedHeadlines()"
        [interval]="headlineIntervalMs()"
        [paused]="paused()"
        class="hero-rotating-heading"
      />

      <!-- 2. Primary "Select files" Button + Dropdown Chevron & Source Menu -->
      <div class="hero-action-group">
        <div class="select-interactive-area">
          <div class="select-btn-anchor-wrapper" #dropdownContainer>
            <div class="hero-select-control-group">
              <button
                type="button"
                class="hero-select-btn"
                (click)="openFilePicker()"
                [attr.aria-label]="resolvedSelectButtonAriaLabel()"
              >
                <ts-icon name="plus" [size]="16" class="btn-icon" />
                <span class="btn-label-text">{{ resolvedSelectButtonLabel() }}</span>
              </button>

              @if (showSourceDropdown()) {
                <button
                  type="button"
                  class="hero-select-chevron-btn"
                  (click)="toggleSourceMenu($event)"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="isMenuOpen()"
                  [attr.aria-label]="i18n.t('shell.dropzone.moreUploadOptions')"
                  [title]="i18n.t('shell.dropzone.moreSources')"
                >
                  <ts-icon
                    name="chevron-down"
                    [size]="14"
                    class="hero-select-chevron"
                    [class.is-rotated]="isMenuOpen()"
                  />
                </button>
              }
            </div>

            @if (showSourceDropdown() && sourceMenu.rendered()) {
              <div
                class="source-vertical-menu"
                [class.is-closing]="sourceMenu.closing()"
                role="menu"
                [attr.aria-label]="i18n.t('shell.dropzone.fileSourceOptions')"
              >
                @for (src of resolvedSources(); track src.id; let idx = $index) {
                  @if (cloudProviderForSource(src.id); as cloudProvider) {
                    <ts-cloud-source-item
                      [provider]="cloudProvider"
                      [label]="src.label"
                      [logo]="src.logo || ''"
                      [isConfigured]="src.isConfigured"
                      [tooltip]="src.tooltip || src.label"
                      [unconfiguredBadge]="i18n.t('shell.dropzone.comingSoon')"
                      [itemIndex]="idx"
                      (pickDefault)="onSourceOptionClick(src)"
                      (pickAccount)="onCloudAccountPicked(src, $event)"
                      (accountAdded)="onCloudAccountPicked(src, $event)"
                    />
                  } @else {
                    <button
                      type="button"
                      role="menuitem"
                      class="menu-item-btn"
                      [style.--item-index]="idx"
                      [class.is-unconfigured]="!src.isConfigured"
                      [attr.aria-disabled]="!src.isConfigured"
                      [title]="src.isConfigured ? (src.tooltip || src.label) : i18n.t('shell.dropzone.comingSoon')"
                      (click)="onSourceOptionClick(src, $event)"
                      (pointerenter)="hoveredSourceId.set(src.id)"
                      (pointerleave)="clearHoveredSource(src.id)"
                      (focusin)="hoveredSourceId.set(src.id)"
                      (focusout)="clearHoveredSource(src.id)"
                    >
                      <span class="item-icon-circle">
                        @if (src.id === 'clipboard') {
                          <app-tool-mapped-icon
                            toolId="clipboard"
                            [size]="16"
                            [active]="hoveredSourceId() === 'clipboard'"
                          />
                        } @else if (src.logo) {
                          <img [src]="src.logo" alt="" aria-hidden="true" class="item-brand-logo" />
                        } @else {
                          <ts-icon [name]="src.icon" [size]="16" />
                        }
                      </span>
                      <span class="item-label">{{ src.label }}</span>
                      @if (!src.isConfigured) {
                        <span class="item-badge-coming-soon">{{ i18n.t('shell.dropzone.comingSoon') }}</span>
                      }
                    </button>
                  }
                }
              </div>
            }
          </div>
        </div>

        @if (subtext()) {
          <p class="hero-subtitle">{{ resolveKey(subtext()) }}</p>
        }

        @if (limitsText()) {
          <p class="hero-limits-line">{{ resolveKey(limitsText()) }}</p>
        }

        @if (showPrivacyBadge() && resolvedPrivacyBadgeText()) {
          <div class="hero-privacy-badge" role="note">
            <ts-icon name="shield-check" [size]="14" class="privacy-icon" />
            <span>{{ resolvedPrivacyBadgeText() }}</span>
          </div>
        }

        @if (validationError()) {
          <div class="hero-validation-error" role="alert">
            <ts-icon name="alert-circle" [size]="14" />
            <span>{{ resolveKey(validationError() || '') }}</span>
          </div>
        }
      </div>

      <!-- 3. Popular Presets / Chips Grid -->
      <ts-chip-grid
        [label]="resolvedPopularLabel()"
        [ariaLabel]="resolvedPopularAriaLabel()"
        [chips]="chips()"
        [groups]="chipGroups()"
        [cycleIntervalMs]="chipCycleIntervalMs()"
        [paused]="paused()"
        [activeChipId]="activeChipId()"
        (chipSelected)="onChipClick($event)"
      />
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
      border-radius: var(--ts-radius-card, 20px);
      transition: background-color 180ms ease, outline-color 180ms ease;
    }

    .tool-hero-root.fill-viewport {
      min-height: calc(100dvh - 132px);
      padding: 24px 20px;
    }

    .tool-hero-root.is-drag-over {
      outline: 2px dashed var(--tool-accent, var(--accent, #2563EB));
      outline-offset: -4px;
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.05));
    }

    .hidden-file-input {
      display: none;
    }

    .hero-drop-overlay {
      position: absolute;
      inset: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: inherit;
      background: color-mix(in srgb, var(--ts-surface-raised, #FFFFFF) 86%, transparent);
      backdrop-filter: blur(4px);
      pointer-events: none;
    }

    :host-context([data-theme="dark"]) .hero-drop-overlay,
    [data-theme="dark"] .hero-drop-overlay {
      background: rgba(15, 23, 42, 0.84);
    }

    .hero-drop-overlay-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      padding: 24px 36px;
      border-radius: 16px;
      border: 2px dashed var(--tool-accent, var(--accent, #2563EB));
      background: var(--ts-surface-raised, #FFFFFF);
      color: var(--tool-accent, var(--accent, #2563EB));
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.12);
    }

    :host-context([data-theme="dark"]) .hero-drop-overlay-box,
    [data-theme="dark"] .hero-drop-overlay-box {
      background: #141416;
      color: #60A5FA;
    }

    .drop-overlay-text {
      font-size: 16px;
      font-weight: 700;
      letter-spacing: -0.01em;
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

    .select-interactive-area {
      display: flex;
      flex-direction: column;
      align-items: center;
      position: relative;
      width: 100%;
      max-width: 480px;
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
      animation: tsHeroMenuIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .source-vertical-menu.is-closing {
      pointer-events: none;
      animation: tsHeroMenuOut 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }

    @keyframes tsHeroMenuIn {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tsHeroMenuOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
    }

    @keyframes tsHeroMenuItemIn {
      from {
        opacity: 0;
        transform: translateY(-4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    :host-context([data-theme="dark"]) .source-vertical-menu,
    [data-theme="dark"] .source-vertical-menu {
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
      transition: background 150ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1);
      animation: tsHeroMenuItemIn 210ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
      animation-delay: calc(var(--item-index, 0) * 20ms);
    }

    .source-vertical-menu.is-closing .menu-item-btn {
      animation: none;
    }

    .menu-item-btn:active:not(.is-unconfigured) {
      transform: scale(0.985);
    }

    @media (prefers-reduced-motion: reduce) {
      .source-vertical-menu {
        animation: tsHeroMenuFadeIn 80ms linear forwards !important;
      }

      .source-vertical-menu.is-closing {
        animation: tsHeroMenuFadeOut 80ms linear forwards !important;
      }

      .menu-item-btn {
        animation: none !important;
        transition: background 80ms linear !important;
      }
    }

    @keyframes tsHeroMenuFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tsHeroMenuFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    :host-context([data-theme="dark"]) .menu-item-btn,
    [data-theme="dark"] .menu-item-btn {
      color: #F8FAFC;
    }

    .menu-item-btn:hover:not(.is-unconfigured) {
      background: var(--surface-hover, #F1F5F9);
    }

    :host-context([data-theme="dark"]) .menu-item-btn:hover:not(.is-unconfigured),
    [data-theme="dark"] .menu-item-btn:hover:not(.is-unconfigured) {
      background: rgba(255, 255, 255, 0.08);
    }

    .menu-item-btn.is-unconfigured {
      cursor: not-allowed;
      opacity: 0.65;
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

    :host-context([data-theme="dark"]) .item-icon-circle,
    [data-theme="dark"] .item-icon-circle {
      background: #0F172A;
      color: #60A5FA;
    }

    .item-brand-logo {
      width: 16px;
      height: 16px;
      object-fit: contain;
    }

    .item-label {
      font-size: 13px;
      font-weight: 500;
      flex: 1;
    }

    .item-badge-coming-soon {
      font-size: 11px;
      color: var(--text-3, #94A3B8);
    }

    .source-menu-divider {
      height: 1px;
      background: var(--border-subtle, #E2E8F0);
      margin: 4px 6px;
    }

    :host-context([data-theme="dark"]) .source-menu-divider,
    [data-theme="dark"] .source-menu-divider {
      background: rgba(255, 255, 255, 0.1);
    }

    .item-badge-count {
      font-size: 11px;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: 999px;
      background: rgba(37, 99, 235, 0.14);
      color: var(--tool-accent, #2563EB);
    }

    .hero-subtitle {
      font-size: 13.5px;
      color: var(--text-2, #475569);
      margin: 4px 0 0;
      max-width: 860px;
      line-height: 1.45;
    }

    .hero-limits-line {
      font-size: 12.5px;
      color: var(--text-3, #64748B);
      margin: 0;
      line-height: 1.4;
    }

    :host-context([data-theme="dark"]) .hero-subtitle,
    [data-theme="dark"] .hero-subtitle {
      color: #CBD5E1;
    }

    :host-context([data-theme="dark"]) .hero-limits-line,
    [data-theme="dark"] .hero-limits-line {
      color: #94A3B8;
    }

    .hero-privacy-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 2px;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      color: var(--text, #0F172A);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
    }

    :host-context([data-theme="dark"]) .hero-privacy-badge,
    [data-theme="dark"] .hero-privacy-badge {
      color: #E2E8F0;
      border-color: rgba(255, 255, 255, 0.12);
    }

    .privacy-icon {
      color: var(--tool-accent, var(--accent, #2563EB));
    }

    .hero-validation-error {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
      padding: 6px 12px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 500;
      background: rgba(239, 68, 68, 0.1);
      color: #DC2626;
      border: 1px solid rgba(239, 68, 68, 0.25);
    }

    :host-context([data-theme="dark"]) .hero-validation-error,
    [data-theme="dark"] .hero-validation-error {
      color: #FCA5A5;
      background: rgba(239, 68, 68, 0.16);
    }

    @media (max-width: 640px) {
      .tool-hero-root {
        padding: 24px 12px 24px;
      }
    }
  `]
})
export class ToolHeroComponent implements OnDestroy {
  readonly headingId = input<string>('tool-hero-heading');
  readonly heading = input<string>('');
  readonly accentWord = input<string>('');
  readonly headlines = input<HeroLine[]>([]);
  readonly headlineIntervalMs = input<number>(5000);
  readonly paused = input<boolean>(false);
  readonly fillViewport = input<boolean>(false);
  readonly chipCycleIntervalMs = input<number>(4000);

  readonly subtext = input<string>('');
  readonly limitsText = input<string>('');
  readonly privacyBadgeText = input<string>('Files are processed in your browser');
  readonly showPrivacyBadge = input<boolean>(false);

  readonly selectButtonLabel = input<string>('Select files');
  readonly selectButtonAriaLabel = input<string>('Select files');
  readonly showSourceDropdown = input<boolean>(true);
  readonly sources = input<HeroSourceOption[]>(DEFAULT_HERO_SOURCES);
  readonly hoveredSourceId = signal<string | null>(null);

  clearHoveredSource(id: string): void {
    if (this.hoveredSourceId() === id) this.hoveredSourceId.set(null);
  }

  readonly multiple = input<boolean>(true);
  readonly acceptedFormats = input<string>('*/*');
  readonly acceptedExtensions = input<readonly string[]>([]);
  readonly acceptedMimeTypes = input<readonly string[]>([]);
  readonly maxFileSizeBytes = input<number>(0);
  readonly maxFiles = input<number>(0);
  readonly showDropOverlay = input<boolean>(true);
  readonly dropOverlayText = input<string>('Drop PDFs here');

  readonly popularLabel = input<string>('POPULAR CONVERSIONS');
  readonly popularAriaLabel = input<string>('Popular options');
  readonly chips = input<PresetChipItem[]>([]);
  readonly chipGroups = input<PresetChipItem[][]>([]);
  readonly activeChipId = input<string | null>(null);
  readonly openPickerOnChipSelect = input<boolean>(true);
  readonly externalError = input<string | null>(null);

  readonly filesSelected = output<File[]>();
  readonly filesRejected = output<DropZoneRejectedFile[]>();
  readonly presetSelected = output<PresetChipItem>();
  readonly sourceSelected = output<HeroSourceOption>();

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  readonly dropdownContainer = viewChild<ElementRef<HTMLElement>>('dropdownContainer');
  readonly i18n = inject(ToolI18nService);
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly cloudOneDrive = inject(CloudOneDriveService, { optional: true });
  private readonly cloudClipboard = inject(CloudClipboardService, { optional: true });

  resolveKey(val: string): string {
    if (!val) return '';
    return this.i18n.hasKey(val) ? this.i18n.t(val) : val;
  }

  resolvedPrivacyBadgeText(): string {
    const raw = this.privacyBadgeText();
    return raw === 'Files are processed in your browser' ? this.i18n.t('shell.dropzone.privacyBadge') : this.resolveKey(raw);
  }

  resolvedSelectButtonLabel(): string {
    const raw = this.selectButtonLabel();
    return raw === 'Select files' ? this.i18n.t('shell.dropzone.selectFiles') : this.resolveKey(raw);
  }

  resolvedSelectButtonAriaLabel(): string {
    const raw = this.selectButtonAriaLabel();
    return raw === 'Select files' ? this.i18n.t('shell.dropzone.selectFiles') : this.resolveKey(raw);
  }

  resolvedDropOverlayText(): string {
    const raw = this.dropOverlayText();
    return raw === 'Drop PDFs here' ? this.i18n.t('shell.dropzone.dropPdfsOverlay') : this.resolveKey(raw);
  }

  resolvedPopularLabel(): string {
    const raw = this.popularLabel();
    return raw === 'POPULAR CONVERSIONS' ? this.i18n.t('shell.dropzone.popularConversions') : this.resolveKey(raw);
  }

  resolvedPopularAriaLabel(): string {
    const raw = this.popularAriaLabel();
    return raw === 'Popular options' ? this.i18n.t('shell.dropzone.popularOptionsAria') : this.resolveKey(raw);
  }

  readonly resolvedSources = computed<HeroSourceOption[]>(() => {
    const dbxReady = Boolean(this.cloudDropbox?.isConfigured());
    const driveReady = Boolean(this.cloudGoogleDrive?.isPickerConfigured());
    const oneDriveReady = Boolean(this.cloudOneDrive?.isConfigured());
    const mapped = this.sources().map((s) => {
      if (s.id === 'device') {
        return {
          ...s,
          label: s.label === 'This device' ? this.i18n.t('shell.dropzone.thisDevice') : s.label,
          ariaLabel: s.ariaLabel === 'Upload from this device' ? this.i18n.t('shell.dropzone.uploadFromDeviceAria') : s.ariaLabel,
          tooltip: s.tooltip === 'Choose files from this device' ? this.i18n.t('shell.dropzone.chooseFromDevice') : s.tooltip
        };
      }
      if (s.id === 'dropbox') {
        return {
          ...s,
          label: s.label === 'Dropbox' ? this.i18n.t('shell.cloud.dropbox') : s.label,
          ariaLabel: s.ariaLabel === 'Add from Dropbox' ? this.i18n.t('shell.cloud.addFromDropboxAria') : s.ariaLabel,
          tooltip: dbxReady ? this.i18n.t('shell.cloud.importFromDropbox') : this.i18n.t('shell.dropzone.comingSoon'),
          isConfigured: dbxReady || s.isConfigured
        };
      }
      if (s.id === 'drive') {
        return {
          ...s,
          label: s.label === 'Google Drive' ? this.i18n.t('shell.cloud.googleDrive') : s.label,
          ariaLabel: s.ariaLabel === 'Add from Google Drive' ? this.i18n.t('shell.cloud.addFromGoogleDriveAria') : s.ariaLabel,
          tooltip: driveReady ? this.i18n.t('shell.cloud.importFromGoogleDrive') : this.i18n.t('shell.dropzone.comingSoon'),
          isConfigured: driveReady || s.isConfigured
        };
      }
      if (s.id === 'onedrive') {
        return {
          ...s,
          label: s.label === 'OneDrive' || s.label === 'Microsoft OneDrive' ? this.i18n.t('shell.cloud.microsoftOneDrive') : s.label,
          tooltip: oneDriveReady ? this.i18n.t('shell.cloud.importFromOneDrive') : this.i18n.t('shell.dropzone.comingSoon'),
          isConfigured: oneDriveReady || s.isConfigured
        };
      }
      if (s.id === 'clipboard') {
        return {
          ...s,
          label: s.label === 'Clipboard' ? this.i18n.t('shell.dropzone.clipboard') : s.label,
          ariaLabel: s.ariaLabel === 'Import from clipboard' ? this.i18n.t('shell.dropzone.importFromClipboard') : s.ariaLabel,
          tooltip: s.tooltip === 'Import from Acklet Clipboard or device clipboard' ? this.i18n.t('shell.dropzone.importClipboardTooltip') : s.tooltip
        };
      }
      return s;
    });
    if (oneDriveReady && !mapped.some((s) => s.id === 'onedrive')) {
      const insertAt = mapped.findIndex((s) => s.id === 'clipboard');
      const oneDriveOption: HeroSourceOption = {
        id: 'onedrive',
        label: this.i18n.t('shell.cloud.microsoftOneDrive'),
        ariaLabel: this.i18n.t('shell.cloud.addFromOneDriveAria'),
        tooltip: this.i18n.t('shell.cloud.importFromOneDrive'),
        logo: CLOUD_BRAND_ICONS.oneDrive,
        icon: 'onedrive',
        isConfigured: true
      };
      if (insertAt >= 0) {
        mapped.splice(insertAt, 0, oneDriveOption);
      } else {
        mapped.push(oneDriveOption);
      }
    }
    return mapped;
  });

  readonly isDragActive = signal<boolean>(false);
  readonly sourceMenu = createAnimatedDisclosure(170);
  readonly isMenuOpen = this.sourceMenu.open;
  readonly internalError = signal<string | null>(null);

  readonly validationError = computed<string | null>(() => {
    return this.externalError() || this.internalError();
  });

  readonly resolvedHeadlines = computed<HeroLine[]>(() => {
    this.i18n.locale();
    const hList = this.headlines();
    if (hList.length > 0) {
      return hList.map((item) => ({
        ...item,
        text: this.resolveKey(item.text),
        highlight: item.highlight ? this.resolveKey(item.highlight) : undefined,
      }));
    }
    const h = this.resolveKey(this.heading());
    if (h) {
      return [{ text: h, highlight: this.resolveKey(this.accentWord()) }];
    }
    return [];
  });

  ngOnDestroy(): void {
    this.sourceMenu.destroy();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isMenuOpen()) return;
    const container = this.dropdownContainer()?.nativeElement;
    if (container && !container.contains(event.target as Node)) {
      this.sourceMenu.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.sourceMenu.close();
  }

  openFilePicker(): void {
    this.internalError.set(null);
    this.sourceMenu.close();
    const inputEl = this.fileInput()?.nativeElement;
    if (inputEl) {
      inputEl.value = '';
      inputEl.click();
    }
  }

  toggleSourceMenu(event: Event): void {
    event.stopPropagation();
    this.sourceMenu.toggle();
  }

  cloudProviderForSource(sourceId: string): CloudProviderId | null {
    if (sourceId === 'drive') return 'google';
    if (sourceId === 'dropbox') return 'dropbox';
    if (sourceId === 'onedrive') return 'onedrive';
    return null;
  }

  onCloudAccountPicked(src: HeroSourceOption, account: UnifiedCloudAccount | null): void {
    this.sourceMenu.close();
    this.sourceSelected.emit(src);
    if (src.id === 'dropbox' || src.id === 'drive' || src.id === 'onedrive') {
      void this.openCloudPicker(src.id, account?.id);
    }
  }

  onSourceOptionClick(src: HeroSourceOption, event?: Event): void {
    event?.stopPropagation();
    if (!src.isConfigured) {
      return;
    }
    this.sourceMenu.close();
    this.sourceSelected.emit(src);
    if (src.id === 'device') {
      this.openFilePicker();
    } else if (src.id === 'clipboard') {
      void this.openClipboardPicker();
    } else if (src.id === 'dropbox' || src.id === 'drive' || src.id === 'onedrive') {
      void this.openCloudPicker(src.id);
    }
  }

  private async openClipboardPicker(): Promise<void> {
    this.internalError.set(null);
    const files = await (this.cloudClipboard?.openImportPicker({
      title: this.i18n.t('shell.dropzone.importFromClipboard'),
      accept: this.acceptedMimeTypes(),
      acceptExtensions: this.acceptedExtensions(),
      multiple: this.multiple()
    }) ?? Promise.resolve([]));
    if (files.length === 0) return;

    const result = validateDropZoneFiles(files, {
      acceptedExtensions: this.acceptedExtensions(),
      acceptedMimeTypes: this.acceptedMimeTypes(),
      maxFileSizeBytes: this.maxFileSizeBytes(),
      maxFiles: this.maxFiles()
    });
    if (result.rejected.length > 0) {
      this.onFilesRejected(result.rejected);
    }
    if (result.accepted.length > 0) {
      this.onFilesAccepted(result.accepted);
    }
  }

  private async openCloudPicker(provider: 'dropbox' | 'drive' | 'onedrive', accountId?: string): Promise<void> {
    this.internalError.set(null);
    const pickerOpts = {
      title: provider === 'drive'
        ? this.i18n.t('shell.cloud.importFromGoogleDrive')
        : provider === 'onedrive'
          ? this.i18n.t('shell.cloud.importFromOneDrive')
          : this.i18n.t('shell.cloud.importFromDropbox'),
      acceptExtensions: this.acceptedExtensions(),
      multiple: this.multiple(),
      accountId
    };
    const files = provider === 'drive'
      ? await (this.cloudGoogleDrive?.openImportPicker(pickerOpts) ?? Promise.resolve([]))
      : provider === 'onedrive'
        ? await (this.cloudOneDrive?.openImportPicker(pickerOpts, accountId) ?? Promise.resolve([]))
        : await (this.cloudDropbox?.openImportPicker(pickerOpts) ?? Promise.resolve([]));
    if (files.length === 0) return;

    const result = validateDropZoneFiles(files, {
      acceptedExtensions: this.acceptedExtensions(),
      acceptedMimeTypes: this.acceptedMimeTypes(),
      maxFileSizeBytes: this.maxFileSizeBytes(),
      maxFiles: this.maxFiles()
    });
    if (result.rejected.length > 0) {
      this.onFilesRejected(result.rejected);
    }
    if (result.accepted.length > 0) {
      this.onFilesAccepted(result.accepted);
    }
  }

  onChipClick(chip: PresetChipItem): void {
    this.internalError.set(null);
    this.presetSelected.emit(chip);
    if (this.openPickerOnChipSelect()) {
      this.openFilePicker();
    }
  }

  onDragActiveChange(active: boolean): void {
    this.isDragActive.set(active);
  }

  onFilesAccepted(files: File[]): void {
    this.internalError.set(null);
    this.filesSelected.emit(files);
  }

  onFilesRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.internalError.set(rejected[0].message);
    }
    this.filesRejected.emit(rejected);
  }

  onFileInputChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const files = inputEl.files ? Array.from(inputEl.files) : [];
    inputEl.value = '';
    if (files.length === 0) return;

    const result = validateDropZoneFiles(files, {
      acceptedExtensions: this.acceptedExtensions(),
      acceptedMimeTypes: this.acceptedMimeTypes(),
      maxFileSizeBytes: this.maxFileSizeBytes(),
      maxFiles: this.maxFiles()
    });

    if (result.rejected.length > 0) {
      this.onFilesRejected(result.rejected);
    }
    if (result.accepted.length > 0) {
      this.onFilesAccepted(result.accepted);
    }
  }
}
