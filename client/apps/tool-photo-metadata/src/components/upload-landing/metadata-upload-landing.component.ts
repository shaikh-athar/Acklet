// apps/tool-photo-metadata/src/components/upload-landing/metadata-upload-landing.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  viewChild,
  ElementRef,
  HostListener,
  OnInit,
  OnDestroy,
  PLATFORM_ID,
  inject,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { TsIconComponent, TsCloudSourceItemComponent, CloudDropboxService, CloudGoogleDriveService, UnifiedCloudAccount, createAnimatedDisclosure } from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { resolveActiveOperationFromLocation } from '@acklet/shared';
import { MetadataRotatingHeadingComponent } from '../rotating-heading/metadata-rotating-heading.component';
import { FILE_PICKER_ACCEPT } from '../../engine/binary-reader.util';
import {
  PHOTO_METADATA_HERO_LINES,
  POPULAR_METADATA_TASK_GROUPS,
  PopularMetadataTaskChip,
} from '../../config/hero-lines.config';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-metadata-upload-landing',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsCloudSourceItemComponent, ToolMappedIconComponent, MetadataRotatingHeadingComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="pm-landing-root"
      [class.is-drag-over]="isDragOver()"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave($event)"
      (drop)="onDrop($event)"
    >
      <input
        #fileInput
        type="file"
        multiple [attr.accept]="fileAccept"
        class="sr-only"
        [attr.aria-label]="'photo-metadata.metadataUploadLanding.choosePhotosToInspectAndClean' | transloco"
        (change)="onFileInputChange($event)"
      />

      <!-- 1. Changeable / Rotating Hero Headline -->
      <app-metadata-rotating-heading
        [lines]="heroLines"
        [interval]="activeOperation ? 0 : 4200"
        class="pm-hero-heading"
      />

      <!-- 2. Split Pill CTA (+ Select files | ▾) + Source Dropdown + Subtitle -->
      <div class="pm-hero-actions">
        <div #selectGroupRef class="pm-hero-select-shell">
          <div class="pm-hero-select-group">
            <button
              type="button"
              class="pm-hero-select-btn"
              (click)="openPicker()"
              [disabled]="isLoading()"
              [attr.aria-label]="'photo-metadata.metadataUploadLanding.selectFilesFromThisDeviceAria' | transloco"
            >
              @if (isLoading()) {
                <span class="pm-btn-spinner" aria-hidden="true"></span>
                <span>{{ 'photo-metadata.metadataUploadLanding.readingPhotos' | transloco }}</span>
              } @else {
                <ts-icon name="plus" [size]="17" />
                <span>{{ 'photo-metadata.metadataUploadLanding.selectFiles' | transloco }}</span>
              }
            </button>

            <span class="pm-select-divider" aria-hidden="true"></span>

            <button
              type="button"
              class="pm-hero-select-chevron"
              (click)="toggleMenu($event)"
              [disabled]="isLoading()"
              [attr.aria-expanded]="isMenuOpen()"
              aria-haspopup="menu"
              [attr.aria-label]="'photo-metadata.metadataUploadLanding.moreFileSourcesAria' | transloco"
              [attr.title]="'photo-metadata.metadataUploadLanding.moreSourcesTitle' | transloco"
            >
              <ts-icon
                name="chevron-down"
                [size]="16"
                class="pm-menu-chevron"
                [class.is-open]="isMenuOpen()"
              />
            </button>
          </div>

          @if (sourceMenu.rendered()) {
            <div class="pm-source-menu" [class.is-closing]="sourceMenu.closing()" role="menu" [attr.aria-label]="'photo-metadata.metadataUploadLanding.choosePhotoSourceAria' | transloco">
              <button
                type="button"
                class="pm-menu-item"
                role="menuitem"
                [attr.title]="'photo-metadata.metadataUploadLanding.choosePhotosFromThisDeviceTitle' | transloco"
                (click)="onSelectFromDevice()"
              >
                <ts-icon name="hard-drive" [size]="16" class="pm-menu-icon" />
                <span class="pm-menu-label">{{ 'common.sources.thisDevice' | transloco }}</span>
              </button>

              <ts-cloud-source-item
                provider="google"
                label="Google Drive"
                [isConfigured]="isGoogleDriveConfigured()"
                [unconfiguredBadge]="'common.status.setupNeeded' | transloco"
                [tooltip]="'photo-metadata.metadataUploadLanding.importPhotosFromGoogleDrive' | transloco"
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
                [tooltip]="'photo-metadata.metadataUploadLanding.importPhotosFromDropbox' | transloco"
                [itemIndex]="2"
                (pickDefault)="onSelectFromDropbox()"
                (pickAccount)="onSelectFromDropbox($event.id)"
                (accountAdded)="onSelectFromDropbox($event?.id)"
              />

              <button
                type="button"
                class="pm-menu-item"
                role="menuitem"
                [attr.title]="'photo-metadata.metadataUploadLanding.pasteAnImageFromYourClipboard' | transloco"
                (pointerenter)="clipboardItemHovered.set(true)"
                (pointerleave)="clipboardItemHovered.set(false)"
                (focusin)="clipboardItemHovered.set(true)"
                (focusout)="clipboardItemHovered.set(false)"
                (click)="onSelectFromClipboard()"
              >
                <app-tool-mapped-icon toolId="clipboard" [size]="16" [active]="clipboardItemHovered()" class="pm-menu-icon" />
                <span class="pm-menu-label">{{ 'common.sources.clipboard' | transloco }}</span>
                <span class="pm-menu-shortcut">{{ 'photo-metadata.metadataUploadLanding.ctrlV' | transloco }}</span>
              </button>
            </div>
          }
        </div>

        <p class="pm-hero-subtitle">
        {{ 'photo-metadata.metadataUploadLanding.worksWithJpegPngApngWebp' | transloco }}
        </p>
      </div>

      <!-- 3. Popular Tasks Crossfade Grid -->
      <div
        class="pm-popular-wrap"
        (mouseenter)="onPopularHover(true)"
        (mouseleave)="onPopularHover(false)"
        (focusin)="onPopularHover(true)"
        (focusout)="onPopularHover(false)"
      >
        <span class="pm-popular-label">{{ 'photo-metadata.metadataUploadLanding.popularTasks' | transloco }}</span>

        <div class="pm-popular-stage" role="region" [attr.aria-label]="'photo-metadata.metadataUploadLanding.popularPhotoMetadataTasksAria' | transloco">
          @if (previousGroupIndex() !== null && !isReducedMotion()) {
            <div class="pm-popular-grid is-exiting" aria-hidden="true">
              @for (chip of popularGroups[previousGroupIndex()!]; track chip.id) {
                <button type="button" tabindex="-1" class="pm-popular-chip">
                  <span>{{ chip.label | transloco }}</span>
                </button>
              }
            </div>
          }

          <div
            class="pm-popular-grid"
            [class.is-entering]="previousGroupIndex() !== null && !isReducedMotion()"
          >
            @for (chip of popularGroups[currentGroupIndex()]; track chip.id) {
              <button
                type="button"
                class="pm-popular-chip"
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
        <div class="pm-landing-drop-overlay" aria-hidden="true">
          <ts-icon name="upload-cloud" [size]="30" />
          <span>{{ 'photo-metadata.metadataUploadLanding.dropPhotosJpegPngWebpGif' | transloco }}</span>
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

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .pm-landing-root {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: calc(100vh - 110px);
      padding: 24px;
      text-align: center;
      box-sizing: border-box;
      overflow: hidden;
      border-radius: var(--ts-radius-card, 20px);
      transition: background-color 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-landing-root.is-drag-over {
      background: color-mix(in srgb, var(--tool-accent-soft, var(--accent-soft)) 55%, transparent);
      box-shadow: inset 0 0 0 2px var(--tool-accent, var(--accent));
    }

    .pm-hero-heading {
      margin-bottom: 22px;
    }

    .pm-hero-actions {
      position: relative;
      z-index: 30;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      margin-bottom: 30px;
      width: 100%;
      max-width: 560px;
    }

    .pm-hero-select-shell {
      position: relative;
      display: inline-flex;
      justify-content: center;
    }

    .pm-hero-select-group {
      position: relative;
      display: inline-flex;
      align-items: stretch;
      height: 48px;
      border-radius: 9999px;
      overflow: hidden;
      background: var(--pm-btn-blue, #2563EB);
      color: #FFFFFF;
      box-shadow: 0 8px 22px -4px var(--tool-accent-glow, rgba(37, 99, 235, 0.35));
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  filter 200ms ease;
    }

    .pm-hero-select-group:hover {
      transform: translateY(-1px);
      box-shadow: 0 10px 26px -4px var(--tool-accent-glow, rgba(37, 99, 235, 0.42));
      filter: brightness(0.96);
    }

    .pm-hero-select-group:has(:focus-visible) {
      outline: 2px solid var(--tool-accent, var(--accent, #2563EB));
      outline-offset: 3px;
    }

    .pm-hero-select-btn {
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

    .pm-hero-select-btn:hover:not(:disabled),
    .pm-hero-select-chevron:hover:not(:disabled) {
      background: color-mix(in srgb, var(--ts-accent-fg, #FFFFFF) 14%, transparent);
    }

    .pm-hero-select-btn:disabled,
    .pm-hero-select-chevron:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .pm-select-divider {
      width: 1px;
      align-self: stretch;
      margin: 11px 0;
      background: color-mix(in srgb, var(--ts-accent-fg, #FFFFFF) 28%, transparent);
      pointer-events: none;
    }

    .pm-hero-select-chevron {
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

    .pm-btn-spinner {
      width: 15px;
      height: 15px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #FFFFFF;
      border-radius: 999px;
      animation: pmSpin 0.8s linear infinite;
    }

    @keyframes pmSpin {
      to { transform: rotate(360deg); }
    }

    .pm-menu-chevron {
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-menu-chevron.is-open {
      transform: rotate(180deg);
    }

    /* Source Dropdown */
    .pm-source-menu {
      position: absolute;
      top: calc(100% + 10px);
      left: 50%;
      transform: translateX(-50%);
      min-width: 248px;
      padding: 6px;
      border-radius: 16px;
      border: 1px solid var(--border-subtle);
      background: var(--ts-surface-card);
      box-shadow: 0 18px 40px -10px rgba(0, 0, 0, 0.18), 0 4px 12px rgba(0, 0, 0, 0.08);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 100;
      transform-origin: top center;
      animation: pmSourceMenuIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .pm-source-menu.is-closing {
      pointer-events: none;
      animation: pmSourceMenuOut 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }

    .pm-menu-item {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 9px 12px;
      border: none;
      border-radius: 10px;
      background: transparent;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .pm-menu-item:hover:not(:disabled) {
      background: var(--bg-hover);
      font-weight: 600;
    }

    .pm-menu-item.is-disabled {
      opacity: 0.62;
      cursor: not-allowed;
    }

    .pm-menu-icon {
      color: var(--tool-accent, var(--accent, #2563EB));
      flex-shrink: 0;
    }

    .pm-menu-brand-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .pm-menu-label {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
    }

    .pm-menu-badge,
    .pm-menu-shortcut {
      font-size: 11px;
      font-weight: 500;
      color: var(--text-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }

    @keyframes pmSourceMenuIn {
      from {
        opacity: 0;
        transform: translateX(-50%) translateY(-6px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
      }
    }

    @keyframes pmSourceMenuOut {
      from {
        opacity: 1;
        transform: translateX(-50%) translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateX(-50%) translateY(-6px) scale(0.95);
      }
    }

    .pm-hero-subtitle {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-secondary);
      max-width: 490px;
    }

    /* Popular Tasks Crossfade Grid */
    .pm-popular-wrap {
      position: relative;
      z-index: 1;
      width: 100%;
      max-width: 600px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    .pm-popular-label {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text-muted);
      margin-bottom: 12px;
      user-select: none;
    }

    .pm-popular-stage {
      position: relative;
      width: 100%;
      height: 98px;
      overflow: visible;
    }

    .pm-popular-grid {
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

    .pm-popular-grid.is-entering {
      animation: pmPopularIn 900ms ease-in-out forwards;
    }

    .pm-popular-grid.is-exiting {
      animation: pmPopularOut 900ms ease-in-out forwards;
      pointer-events: none;
    }

    .pm-popular-chip {
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 14px;
      border-radius: 9999px;
      border: 1px solid var(--border-subtle);
      background: var(--ts-surface-card);
      color: var(--text-primary);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: var(--shadow-sm);
      transition: border-color 180ms ease,
                  background-color 180ms ease,
                  color 180ms ease,
                  transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 180ms ease;
    }

    .pm-popular-chip span {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .pm-popular-chip:hover {
      border-color: var(--pm-accent-text, #1D4ED8);
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      color: var(--pm-accent-text, #1D4ED8);
      transform: translateY(-1px);
      box-shadow: 0 4px 12px -2px var(--tool-accent-glow, rgba(37, 99, 235, 0.2));
    }

    .pm-landing-drop-overlay {
      position: absolute;
      inset: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      border-radius: var(--ts-radius-inner, 16px);
      border: 2px dashed var(--tool-accent, var(--accent, #2563EB));
      background: color-mix(in srgb, var(--tool-accent-soft, rgba(37, 99, 235, 0.1)) 82%, var(--ts-surface-card));
      backdrop-filter: blur(8px);
      color: var(--accent, #2563EB);
      font-size: 16px;
      font-weight: 700;
      pointer-events: none;
      z-index: 40;
    }

    @keyframes pmPopularIn {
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

    @keyframes pmPopularOut {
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
      .pm-landing-root {
        padding: 16px;
      }

      .pm-hero-heading {
        margin-bottom: 16px;
      }

      .pm-hero-actions {
        margin-bottom: 22px;
      }

      .pm-popular-stage {
        height: 156px;
      }

      .pm-popular-grid {
        grid-template-columns: repeat(2, 1fr);
        gap: 8px;
      }

      .pm-popular-chip {
        min-height: 44px;
        height: 44px;
      }

      .pm-hero-select-chevron {
        min-width: 44px;
        width: 44px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pm-popular-grid,
      .pm-popular-chip,
      .pm-hero-select-group,
      .pm-hero-select-btn,
      .pm-hero-select-chevron,
      .pm-source-menu,
      .pm-landing-root {
        transition: none !important;
        animation: none !important;
        transform: none !important;
      }
    }
  `],
})
export class MetadataUploadLandingComponent implements OnInit, OnDestroy {
  readonly isLoading = input<boolean>(false);
  readonly filesSelected = output<File[]>();
  readonly clipboardPasteClick = output<void>();
  readonly popularTaskSelected = output<PopularMetadataTaskChip>();

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  readonly selectGroupRef = viewChild<ElementRef<HTMLElement>>('selectGroupRef');

  readonly isDragOver = signal<boolean>(false);
  readonly sourceMenu = createAnimatedDisclosure(170);
  readonly isMenuOpen = this.sourceMenu.open;
  readonly clipboardItemHovered = signal<boolean>(false);
  readonly currentGroupIndex = signal<number>(0);
  readonly previousGroupIndex = signal<number | null>(null);
  readonly isReducedMotion = signal<boolean>(false);
  readonly isPopularPaused = signal<boolean>(false);

  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'photo-metadata' ? op : null;
  })();
  readonly heroLines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : PHOTO_METADATA_HERO_LINES;
  readonly popularGroups = POPULAR_METADATA_TASK_GROUPS;
  readonly fileAccept = FILE_PICKER_ACCEPT;

  private readonly platformId = inject(PLATFORM_ID);
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private groupTimerId: ReturnType<typeof setInterval> | null = null;
  private animTimerId: ReturnType<typeof setTimeout> | null = null;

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
      if (!reduced && this.popularGroups.length > 1) {
        this.groupTimerId = setInterval(() => {
          if (this.isPopularPaused()) return;
          const prev = this.currentGroupIndex();
          const next = (prev + 1) % this.popularGroups.length;
          this.previousGroupIndex.set(prev);
          this.currentGroupIndex.set(next);
          if (this.animTimerId) clearTimeout(this.animTimerId);
          this.animTimerId = setTimeout(() => {
            this.previousGroupIndex.set(null);
          }, 950);
        }, 4600);
      }
    }
  }

  ngOnDestroy(): void {
    this.sourceMenu.destroy();
    if (this.groupTimerId) clearInterval(this.groupTimerId);
    if (this.animTimerId) clearTimeout(this.animTimerId);
  }

  openPicker(): void {
    this.sourceMenu.close();
    this.fileInput()?.nativeElement.click();
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.sourceMenu.toggle();
  }

  onSelectFromDevice(): void {
    this.openPicker();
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
      title: provider === 'google' ? 'Import photos from Google Drive' : 'Import photos from Dropbox',
      acceptExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'tiff', 'tif', 'avif', 'heic', 'heif', 'ico'],
      multiple: true,
      accountId
    };
    const files = provider === 'google'
      ? await (this.cloudGoogleDrive?.openImportPicker(opts) ?? Promise.resolve([]))
      : await (this.cloudDropbox?.openImportPicker(opts) ?? Promise.resolve([]));
    if (files.length > 0) {
      this.filesSelected.emit(files);
    }
  }

  onChipClick(chip: PopularMetadataTaskChip): void {
    this.popularTaskSelected.emit(chip);
    this.openPicker();
  }

  onPopularHover(paused: boolean): void {
    this.isPopularPaused.set(paused);
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.filesSelected.emit(Array.from(input.files));
      input.value = '';
    }
  }

  onDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.filesSelected.emit(Array.from(event.dataTransfer.files));
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isMenuOpen()) return;
    const host = this.selectGroupRef()?.nativeElement;
    if (host && !host.contains(event.target as Node)) {
      this.sourceMenu.close();
    }
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    this.sourceMenu.close();
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  resetDragState(): void {
    this.isDragOver.set(false);
  }
}
