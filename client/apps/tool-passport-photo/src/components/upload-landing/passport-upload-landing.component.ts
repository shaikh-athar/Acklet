// apps/tool-passport-photo/src/components/upload-landing/passport-upload-landing.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  output,
  signal,
  OnInit,
  OnDestroy,
  PLATFORM_ID,
  inject,
  HostListener,
  ElementRef,
  viewChild
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { TsIconComponent, TsCloudSourceItemComponent, CloudDropboxService, CloudGoogleDriveService, createAnimatedDisclosure } from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { resolveActiveOperationFromLocation } from '@acklet/shared';
import { PassportRotatingHeadingComponent } from '../rotating-heading/passport-rotating-heading.component';
import {
  PASSPORT_HERO_LINES,
  POPULAR_RESIZER_GROUPS,
  PopularResizerChip
} from '../../config/hero-lines.config';
import { PresetId } from '../../models/passport-photo.models';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-passport-upload-landing',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    TsCloudSourceItemComponent,
    ToolMappedIconComponent,
    PassportRotatingHeadingComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pp-landing-root"
      [class.is-drag-over]="isDragOver()"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onDrop($event)"
    >
      <!-- 1. Changeable / Rotating Hero Headline -->
      <app-passport-rotating-heading
        [lines]="heroLines"
        [interval]="activeOperation ? 0 : 4200"
        class="pp-hero-heading"
      />

      <!-- 2. Primary Upload Split Pill CTA + Source Dropdown + Hint -->
      <div class="pp-hero-actions">
        <div #selectGroupRef class="pp-hero-select-shell">
          <div class="pp-hero-select-group">
            <button
              type="button"
              class="pp-hero-select-btn"
              (click)="onPrimarySelectClick()"
              [disabled]="isLoading()"
            >
              <ts-icon name="plus" [size]="17" />
              <span>{{ (isLoading() ? 'passport-photo.uploadLanding.openingPhoto' : 'passport-photo.uploadLanding.selectPhoto') | transloco }}</span>
            </button>

            <span class="pp-select-divider" aria-hidden="true"></span>

            <button
              type="button"
              class="pp-hero-select-chevron"
              (click)="toggleMenu($event)"
              [disabled]="isLoading()"
              [attr.aria-expanded]="isMenuOpen()"
              aria-haspopup="menu"
              [attr.aria-label]="'passport-photo.passportUploadLanding.morePhotoUploadSourcesAria' | transloco"
            >
              <ts-icon
                name="chevron-down"
                [size]="16"
                class="pp-menu-chevron"
                [class.is-open]="isMenuOpen()"
              />
            </button>
          </div>

          @if (sourceMenu.rendered()) {
            <div class="pp-source-menu" [class.is-closing]="sourceMenu.closing()" role="menu" [attr.aria-label]="'passport-photo.passportUploadLanding.choosePhotoSourceAria' | transloco">
              <button
                type="button"
                class="pp-menu-item"
                role="menuitem"
                [attr.title]="'passport-photo.passportUploadLanding.chooseAPhotoFromThisDevice' | transloco"
                (click)="onSelectFromDevice()"
              >
                <ts-icon name="hard-drive" [size]="16" class="pp-menu-icon" />
                <span class="pp-menu-label">{{ 'common.sources.thisDevice' | transloco }}</span>
              </button>

              <ts-cloud-source-item
                provider="google"
                label="Google Drive"
                [isConfigured]="isGoogleDriveConfigured()"
                [unconfiguredBadge]="'common.status.setupNeeded' | transloco"
                [tooltip]="'passport-photo.passportUploadLanding.importAPhotoFromGoogleDrive' | transloco"
                [itemIndex]="1"
                (pickDefault)="onSelectFromGoogleDrive()"
                (pickAccount)="onSelectFromGoogleDrive($event.id)"
                (accountAdded)="onSelectFromGoogleDrive($event?.id)"
              />

              <ts-cloud-source-item
                provider="dropbox"
                label="Dropbox"
                [isConfigured]="isDropboxConfigured()"
                [unconfiguredBadge]="'common.status.setupNeeded' | transloco"
                [tooltip]="'passport-photo.passportUploadLanding.importAPhotoFromDropbox' | transloco"
                [itemIndex]="2"
                (pickDefault)="onSelectFromDropbox()"
                (pickAccount)="onSelectFromDropbox($event.id)"
                (accountAdded)="onSelectFromDropbox($event?.id)"
              />

              <button
                type="button"
                class="pp-menu-item"
                role="menuitem"
                [attr.title]="'passport-photo.passportUploadLanding.pasteAnImageFromYourClipboard' | transloco"
                (pointerenter)="clipboardItemHovered.set(true)"
                (pointerleave)="clipboardItemHovered.set(false)"
                (focusin)="clipboardItemHovered.set(true)"
                (focusout)="clipboardItemHovered.set(false)"
                (click)="onSelectFromClipboard()"
              >
                <app-tool-mapped-icon toolId="clipboard" [size]="16" [active]="clipboardItemHovered()" class="pp-menu-icon" />
                <span class="pp-menu-label">{{ 'common.sources.clipboard' | transloco }}</span>
                <span class="pp-menu-shortcut">{{ 'passport-photo.passportUploadLanding.ctrlV' | transloco }}</span>
              </button>
            </div>
          }
        </div>

        <p class="pp-hero-subtitle">
          {{ 'passport-photo.passportUploadLanding.dragAmpDropAPhotoAnywhere' | transloco }}
        </p>
      </div>

      <!-- 3. Popular Resizer Presets Crossfade Grid -->
      <div
        class="pp-popular-wrap"
        (mouseenter)="onPopularHover(true)"
        (mouseleave)="onPopularHover(false)"
        (focusin)="onPopularHover(true)"
        (focusout)="onPopularHover(false)"
      >
        <span class="pp-popular-label">{{ 'passport-photo.passportUploadLanding.popularResizers' | transloco }}</span>

        <div class="pp-popular-stage" role="region" [attr.aria-label]="'passport-photo.passportUploadLanding.popularPassportAndVisaPhotoPresets' | transloco">
          @if (previousGroupIndex() !== null && !isReducedMotion()) {
            <div class="pp-popular-grid is-exiting" aria-hidden="true">
              @for (chip of popularGroups[previousGroupIndex()!]; track chip.presetId) {
                <button type="button" tabindex="-1" class="pp-popular-chip">
                  <span>{{ chip.label | transloco }}</span>
                </button>
              }
            </div>
          }

          <div
            class="pp-popular-grid"
            [class.is-entering]="previousGroupIndex() !== null && !isReducedMotion()"
          >
            @for (chip of popularGroups[currentGroupIndex()]; track chip.presetId) {
              <button
                type="button"
                class="pp-popular-chip"
                (click)="onChipClick(chip)"
                [title]="chip.label | transloco"
              >
                <span>{{ chip.label | transloco }}</span>
              </button>
            }
          </div>
        </div>
      </div>

      @if (isDragOver()) {
        <div class="pp-landing-drop-overlay" aria-hidden="true">
          <ts-icon name="upload-cloud" [size]="30" />
          <span>{{ 'passport-photo.passportUploadLanding.dropYourPhotoToStartResizing' | transloco }}</span>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex: 1 1 0%;
      width: 100%;
      height: 100%;
      min-height: 0;
    }

    .pp-landing-root {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      max-height: 100%;
      min-height: 0;
      padding: 20px 24px;
      text-align: center;
      box-sizing: border-box;
      overflow: hidden;
      border-radius: var(--ts-radius-card, 20px);
      transition: background-color 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pp-landing-root.is-drag-over {
      background: color-mix(in srgb, var(--tool-accent-soft, var(--accent-soft)) 55%, transparent);
      box-shadow: inset 0 0 0 2px var(--tool-accent, var(--accent));
    }

    .pp-hero-heading {
      margin-bottom: 22px;
    }

    .pp-hero-actions {
      position: relative;
      z-index: 30;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      margin-bottom: 30px;
      width: 100%;
      max-width: 540px;
    }

    .pp-hero-select-shell {
      position: relative;
      display: inline-flex;
      justify-content: center;
    }

    .pp-hero-select-group {
      position: relative;
      display: inline-flex;
      align-items: stretch;
      height: 48px;
      border-radius: 9999px;
      overflow: hidden;
      background: var(--tool-accent, var(--accent));
      color: var(--ts-accent-fg, #FFFFFF);
      box-shadow: 0 8px 22px -4px var(--tool-accent-glow, var(--accent-glow));
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  filter 200ms ease;
    }

    .pp-hero-select-group:hover {
      transform: translateY(-1px);
      box-shadow: 0 10px 26px -4px var(--tool-accent-glow, var(--accent-glow));
      filter: brightness(0.96);
    }

    .pp-hero-select-group:has(:focus-visible) {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 3px;
    }

    .pp-hero-select-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 100%;
      padding: 0 18px 0 22px;
      border: none;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 15px;
      font-weight: 700;
      border-radius: 9999px 0 0 9999px;
      cursor: pointer;
      white-space: nowrap;
      outline: none !important;
      box-shadow: none !important;
      transition: background-color 150ms ease;
    }

    .pp-hero-select-btn:hover:not(:disabled),
    .pp-hero-select-chevron:hover:not(:disabled) {
      background: color-mix(in srgb, var(--ts-accent-fg, #FFFFFF) 14%, transparent);
    }

    .pp-hero-select-btn:disabled,
    .pp-hero-select-chevron:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .pp-hero-select-shell .pp-hero-select-group button:focus,
    .pp-hero-select-shell .pp-hero-select-group button:focus-visible {
      outline: none !important;
      box-shadow: none !important;
    }

    .pp-hero-select-btn:focus-visible,
    .pp-hero-select-chevron:focus-visible {
      background: color-mix(in srgb, var(--ts-accent-fg, #FFFFFF) 18%, transparent);
    }

    .pp-select-divider {
      width: 1px;
      align-self: stretch;
      margin: 11px 0;
      background: color-mix(in srgb, var(--ts-accent-fg, #FFFFFF) 28%, transparent);
      pointer-events: none;
    }

    .pp-hero-select-chevron {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 42px;
      height: 100%;
      padding-right: 4px;
      border: none;
      background: transparent;
      color: inherit;
      border-radius: 0 9999px 9999px 0;
      cursor: pointer;
      outline: none !important;
      box-shadow: none !important;
      transition: background-color 150ms ease;
    }

    .pp-menu-chevron {
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pp-menu-chevron.is-open {
      transform: rotate(180deg);
    }

    /* Dropdown Source Menu */
    .pp-source-menu {
      position: absolute;
      top: calc(100% + 10px);
      left: 50%;
      transform: translateX(-50%);
      min-width: 248px;
      padding: 6px;
      border-radius: 16px;
      border: 1px solid var(--ts-surface-raised-border, var(--border));
      background: var(--ts-surface-raised, var(--surface));
      box-shadow: 0 18px 40px -10px rgba(0, 0, 0, 0.18), 0 4px 12px rgba(0, 0, 0, 0.08);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 100;
      transform-origin: top center;
      animation: ppSourceMenuIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .pp-source-menu.is-closing {
      pointer-events: none;
      animation: ppSourceMenuOut 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }

    .pp-menu-item {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 9px 12px;
      border: none;
      border-radius: 10px;
      background: transparent;
      color: var(--text);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .pp-menu-item:hover:not(:disabled) {
      background: var(--surface-hover);
      font-weight: 600;
    }

    .pp-menu-item:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: -2px;
    }

    .pp-menu-item.is-disabled {
      opacity: 0.62;
      cursor: not-allowed;
    }

    .pp-menu-icon {
      color: var(--tool-accent-strong, var(--accent));
      flex-shrink: 0;
    }

    .pp-menu-brand-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .pp-menu-label {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
    }

    .pp-menu-badge,
    .pp-menu-shortcut {
      font-size: 11px;
      font-weight: 500;
      color: var(--text-3, var(--text-muted));
      white-space: nowrap;
      flex-shrink: 0;
    }

    @keyframes ppSourceMenuIn {
      from {
        opacity: 0;
        transform: translateX(-50%) translateY(-6px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
      }
    }

    @keyframes ppSourceMenuOut {
      from {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateX(-50%) translateY(-6px) scale(0.95);
      }
    }

    .pp-hero-subtitle {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-2, var(--text-muted));
      max-width: 480px;
    }

    /* Popular Resizer Chips Crossfade Stage */
    .pp-popular-wrap {
      position: relative;
      z-index: 1;
      width: 100%;
      max-width: 580px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    .pp-popular-label {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text-3, var(--text-muted));
      margin-bottom: 12px;
      user-select: none;
    }

    .pp-popular-stage {
      position: relative;
      width: 100%;
      height: 98px;
      overflow: visible;
    }

    .pp-popular-grid {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      padding: 2px;
      will-change: transform, opacity, filter;
    }

    .pp-popular-grid.is-entering {
      animation: ppPopularIn 900ms ease-in-out forwards;
    }

    .pp-popular-grid.is-exiting {
      animation: ppPopularOut 900ms ease-in-out forwards;
      pointer-events: none;
    }

    .pp-popular-chip {
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 14px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: color-mix(in srgb, var(--ts-glass, var(--ts-surface-raised)) 55%, transparent);
      backdrop-filter: blur(6px);
      color: var(--text);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: border-color 180ms ease,
                  background-color 180ms ease,
                  color 180ms ease,
                  transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 180ms ease;
    }

    .pp-popular-chip:hover {
      border-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
      color: var(--tool-accent-strong, var(--accent));
      transform: translateY(-1px);
      box-shadow: 0 4px 12px -2px var(--tool-accent-glow, var(--accent-glow));
    }

    .pp-landing-drop-overlay {
      position: absolute;
      inset: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      border-radius: var(--ts-radius-inner, 16px);
      border: 2px dashed var(--tool-accent, var(--accent));
      background: color-mix(in srgb, var(--tool-accent-soft, var(--accent-soft)) 78%, var(--ts-surface-raised));
      backdrop-filter: blur(8px);
      color: var(--tool-accent-strong, var(--accent));
      font-size: 16px;
      font-weight: 700;
      pointer-events: none;
      z-index: 15;
    }

    @keyframes ppPopularIn {
      from {
        opacity: 0;
        transform: translateY(6px);
        filter: blur(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
    }

    @keyframes ppPopularOut {
      from {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
      to {
        opacity: 0;
        transform: translateY(-6px);
        filter: blur(4px);
      }
    }

    @media (max-width: 639px) {
      .pp-landing-root {
        padding: 16px;
      }

      .pp-hero-heading {
        margin-bottom: 16px;
      }

      .pp-hero-actions {
        margin-bottom: 22px;
      }

      .pp-popular-stage {
        height: 156px;
      }

      .pp-popular-grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 8px;
      }

      .pp-popular-chip {
        min-height: 44px;
        height: 44px;
      }

      .pp-hero-select-chevron {
        min-width: 44px;
        width: 44px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pp-popular-grid {
        animation: none !important;
      }
      .pp-popular-chip,
      .pp-hero-select-group,
      .pp-hero-select-btn,
      .pp-hero-select-chevron,
      .pp-source-menu,
      .pp-landing-root {
        transition: none !important;
        animation: none !important;
        transform: none !important;
      }
    }
  `]
})
export class PassportUploadLandingComponent implements OnInit, OnDestroy {
  readonly isLoading = signal<boolean>(false);

  readonly selectPhotoClick = output<void>();
  readonly clipboardPasteClick = output<void>();
  readonly filesDropped = output<File[]>();
  readonly popularPresetSelected = output<PresetId>();

  readonly selectGroupRef = viewChild<ElementRef<HTMLElement>>('selectGroupRef');
  readonly sourceMenu = createAnimatedDisclosure(170);
  readonly isMenuOpen = this.sourceMenu.open;
  readonly clipboardItemHovered = signal<boolean>(false);

  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'passport-photo' ? op : null;
  })();
  readonly heroLines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : PASSPORT_HERO_LINES;
  readonly popularGroups = POPULAR_RESIZER_GROUPS;

  readonly currentGroupIndex = signal<number>(0);
  readonly previousGroupIndex = signal<number | null>(null);
  readonly isReducedMotion = signal<boolean>(false);
  readonly isHoverPaused = signal<boolean>(false);
  readonly isDragOver = signal<boolean>(false);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private groupTimer: ReturnType<typeof setInterval> | null = null;
  private animTimer: ReturnType<typeof setTimeout> | null = null;

  isDropboxConfigured(): boolean {
    return Boolean(this.cloudDropbox?.isConfigured());
  }

  isGoogleDriveConfigured(): boolean {
    return Boolean(this.cloudGoogleDrive?.isPickerConfigured());
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      let reduced = false;
      try {
        if (typeof window.matchMedia === 'function') {
          reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }
      } catch {}
      this.isReducedMotion.set(reduced);
      if (!reduced) {
        this.groupTimer = setInterval(() => {
          if (this.isHoverPaused()) return;
          const prev = this.currentGroupIndex();
          const next = (prev + 1) % this.popularGroups.length;
          this.previousGroupIndex.set(prev);
          this.currentGroupIndex.set(next);

          if (this.animTimer) clearTimeout(this.animTimer);
          this.animTimer = setTimeout(() => {
            this.previousGroupIndex.set(null);
          }, 950);
        }, 3800);
      }
    }
  }

  ngOnDestroy(): void {
    this.sourceMenu.destroy();
    if (this.groupTimer) clearInterval(this.groupTimer);
    if (this.animTimer) clearTimeout(this.animTimer);
  }

  onPrimarySelectClick(): void {
    this.sourceMenu.close();
    this.selectPhotoClick.emit();
  }

  toggleMenu(e: MouseEvent): void {
    e.stopPropagation();
    this.sourceMenu.toggle();
  }

  onSelectFromDevice(): void {
    this.sourceMenu.close();
    this.selectPhotoClick.emit();
  }

  onSelectFromClipboard(): void {
    this.sourceMenu.close();
    this.clipboardPasteClick.emit();
  }

  async onSelectFromDropbox(accountId?: string): Promise<void> {
    await this.selectFromCloud('dropbox', accountId);
  }

  async onSelectFromGoogleDrive(accountId?: string): Promise<void> {
    await this.selectFromCloud('google', accountId);
  }

  private async selectFromCloud(provider: 'dropbox' | 'google', accountId?: string): Promise<void> {
    this.sourceMenu.close();
    const opts = {
      title: provider === 'google' ? 'Import photo from Google Drive' : 'Import photo from Dropbox',
      acceptExtensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
      multiple: false,
      accountId
    };
    const files = provider === 'google'
      ? await (this.cloudGoogleDrive?.openImportPicker(opts) ?? Promise.resolve([]))
      : await (this.cloudDropbox?.openImportPicker(opts) ?? Promise.resolve([]));
    if (files.length > 0) {
      this.filesDropped.emit(files);
    }
  }

  onPopularHover(paused: boolean): void {
    this.isHoverPaused.set(paused);
  }

  onChipClick(chip: PopularResizerChip): void {
    this.popularPresetSelected.emit(chip.presetId);
  }

  onDragOver(e: DragEvent): void {
    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    this.isDragOver.set(true);
  }

  onDragLeave(e: DragEvent): void {
    const related = e.relatedTarget as Node | null;
    const current = e.currentTarget as HTMLElement | null;
    if (related && current?.contains(related)) return;
    this.isDragOver.set(false);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragOver.set(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      this.filesDropped.emit(Array.from(e.dataTransfer.files));
    }
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  onWindowDragReset(): void {
    this.isDragOver.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    if (!this.isMenuOpen()) return;
    const hostEl = this.selectGroupRef()?.nativeElement;
    if (hostEl && e.target instanceof Node && !hostEl.contains(e.target)) {
      this.sourceMenu.close();
    }
  }

  @HostListener('window:keydown.escape')
  onEscapeKey(): void {
    if (this.isMenuOpen()) {
      this.sourceMenu.close();
    }
  }
}
