// packages/tool-shell/src/components/tool-suite/tool-hero.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  computed,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../icon/ts-icon.component';
import {
  DropZoneDirective,
  DropZoneRejectedFile,
  validateDropZoneFiles
} from '../../directives/drop-zone.directive';
import { HeroLine, RotatingHeadingComponent } from './rotating-heading.component';
import { ChipGridComponent, PresetChipItem } from './chip-grid.component';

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
    icon: 'hard-drive',
    isConfigured: false
  },
  {
    id: 'dropbox',
    label: 'Dropbox',
    ariaLabel: 'Add from Dropbox',
    tooltip: 'Coming soon',
    icon: 'folder-up',
    isConfigured: false
  },
  {
    id: 'clipboard',
    label: 'Clipboard',
    ariaLabel: 'Paste from clipboard',
    tooltip: 'Coming soon',
    icon: 'clipboard-paste',
    isConfigured: false
  }
];

@Component({
  selector: 'ts-tool-hero, app-tool-hero',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    DropZoneDirective,
    RotatingHeadingComponent,
    ChipGridComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="tool-hero-root"
      [class.is-drag-over]="showDropOverlay() && isDragActive()"
      [class.fill-viewport]="fillViewport()"
      tsDropZone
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
            <span class="drop-overlay-text">{{ dropOverlayText() }}</span>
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
                [attr.aria-label]="selectButtonAriaLabel()"
              >
                <ts-icon name="plus" [size]="16" class="btn-icon" />
                <span class="btn-label-text">{{ selectButtonLabel() }}</span>
              </button>

              @if (showSourceDropdown()) {
                <button
                  type="button"
                  class="hero-select-chevron-btn"
                  (click)="toggleSourceMenu($event)"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="isMenuOpen()"
                  aria-label="More upload options"
                  title="More sources"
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

            @if (showSourceDropdown() && isMenuOpen()) {
              <div class="source-vertical-menu" role="menu" aria-label="File source options">
                @for (src of sources(); track src.id) {
                  <button
                    type="button"
                    role="menuitem"
                    class="menu-item-btn"
                    [class.is-unconfigured]="!src.isConfigured"
                    [attr.aria-disabled]="!src.isConfigured"
                    [title]="src.isConfigured ? (src.tooltip || src.label) : 'Coming soon'"
                    (click)="onSourceOptionClick(src, $event)"
                  >
                    <span class="item-icon-circle">
                      @if (src.logo) {
                        <img [src]="src.logo" alt="" aria-hidden="true" class="item-brand-logo" />
                      } @else {
                        <ts-icon [name]="src.icon" [size]="16" />
                      }
                    </span>
                    <span class="item-label">{{ src.label }}</span>
                    @if (!src.isConfigured) {
                      <span class="item-badge-coming-soon">Coming soon</span>
                    }
                  </button>
                }
              </div>
            }
          </div>
        </div>

        @if (subtext()) {
          <p class="hero-subtitle">{{ subtext() }}</p>
        }

        @if (limitsText()) {
          <p class="hero-limits-line">{{ limitsText() }}</p>
        }

        @if (showPrivacyBadge() && privacyBadgeText()) {
          <div class="hero-privacy-badge" role="note">
            <ts-icon name="shield-check" [size]="14" class="privacy-icon" />
            <span>{{ privacyBadgeText() }}</span>
          </div>
        }

        @if (validationError()) {
          <div class="hero-validation-error" role="alert">
            <ts-icon name="alert-circle" [size]="14" />
            <span>{{ validationError() }}</span>
          </div>
        }
      </div>

      <!-- 3. Popular Presets / Chips Grid -->
      <ts-chip-grid
        [label]="popularLabel()"
        [ariaLabel]="popularAriaLabel()"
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
      transition: background 150ms ease;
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
export class ToolHeroComponent {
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

  readonly isDragActive = signal<boolean>(false);
  readonly isMenuOpen = signal<boolean>(false);
  readonly internalError = signal<string | null>(null);

  readonly validationError = computed<string | null>(() => {
    return this.externalError() || this.internalError();
  });

  readonly resolvedHeadlines = computed<HeroLine[]>(() => {
    const hList = this.headlines();
    if (hList.length > 0) return hList;
    const h = this.heading();
    if (h) {
      return [{ text: h, highlight: this.accentWord() }];
    }
    return [];
  });

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isMenuOpen()) return;
    const container = this.dropdownContainer()?.nativeElement;
    if (container && !container.contains(event.target as Node)) {
      this.isMenuOpen.set(false);
    }
  }

  openFilePicker(): void {
    this.internalError.set(null);
    this.isMenuOpen.set(false);
    const inputEl = this.fileInput()?.nativeElement;
    if (inputEl) {
      inputEl.value = '';
      inputEl.click();
    }
  }

  toggleSourceMenu(event: Event): void {
    event.stopPropagation();
    this.isMenuOpen.set(!this.isMenuOpen());
  }

  onSourceOptionClick(src: HeroSourceOption, event: Event): void {
    event.stopPropagation();
    if (!src.isConfigured) {
      return;
    }
    this.isMenuOpen.set(false);
    this.sourceSelected.emit(src);
    if (src.id === 'device') {
      this.openFilePicker();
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
