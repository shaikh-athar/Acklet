// apps/tool-file-converter/src/components/document-converter/file-list.component.ts
import { Component, ChangeDetectionStrategy, input, output, computed, signal, ElementRef, ViewChild, HostListener, inject, NgZone, ChangeDetectorRef, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent, CloudDropboxService, CloudGoogleDriveService, CloudClipboardService } from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { FileJobItem } from '../../converter.models';
import { DOCUMENT_CONVERTER_CONFIG } from '../../converter.config';
import { SOURCE_ICONS } from '../../config/source-icons.config';
import { FileCardComponent } from './file-card.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-file-list',
  standalone: true,
  imports: [CommonModule, TsIconComponent, ToolMappedIconComponent, FileCardComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="workspace-stage" [attr.aria-label]="'file-converter.fileList.selectedFilesToConvertAria' | transloco">
      <!-- Stage Header Bar (Matches Image Compressor Reference with Frosted Sticky Support) -->
      @if (files().length > 0 && !isOutputScreen()) {
        <div class="stage-header-bar" [class.is-scrolled]="isHeaderScrolled()">
          <div class="stage-title-group">
            <h2 class="stage-title" id="file-converter-stage-heading">{{ headingTitle() }}</h2>
            <span class="stage-count-badge font-mono">{{ files().length }} / {{ maxFiles }}</span>
          </div>

          <!-- Right-aligned actions in strict order: Add Files split button, Clear -->
          <div class="stage-actions-group">
            <!-- 1. Add Files Split Button with Source Menu Dropdown -->
            <div class="add-images-split-wrapper">
              <div
                class="add-files-btn-group"
                [class.is-disabled]="files().length >= maxFiles || isConverting()"
              >
                <button
                  type="button"
                  class="add-files-label-btn"
                  (click)="openPicker()"
                  [disabled]="files().length >= maxFiles || isConverting()"
                  [attr.title]="'file-converter.fileList.addFilesFromThisDeviceTitle' | transloco"
                  [attr.aria-label]="'file-converter.fileList.addFilesAria' | transloco"
                >
                  <ts-icon name="plus" [size]="14" />
                  <span class="btn-text">
                    <span class="text-desktop">{{ 'file-converter.fileList.addFiles' | transloco }}</span>
                    <span class="text-mobile">{{ 'file-converter.fileList.add' | transloco }}</span>
                  </span>
                </button>
                <button
                  type="button"
                  class="add-files-chevron-btn"
                  (click)="toggleAddMenu($event)"
                  [disabled]="files().length >= maxFiles || isConverting()"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="isAddMenuOpen()"
                  aria-controls="workspace-add-source-menu"
                  [attr.aria-label]="'file-converter.fileList.chooseFileSourceAria' | transloco"
                  [attr.title]="'file-converter.fileList.chooseFileSourceAria' | transloco"
                >
                  <ts-icon name="chevron-down" [size]="14" class="add-files-chevron" [class.is-rotated]="isAddMenuOpen()" />
                </button>
              </div>

              @if (isAddMenuOpen() || isAddMenuClosing()) {
                <div
                  id="workspace-add-source-menu"
                  class="source-vertical-menu working-source-menu"
                  [class.is-closing]="isAddMenuClosing()"
                  role="menu"
                  [attr.aria-label]="'file-converter.fileList.addFileSourcesAria' | transloco"
                  (click)="$event.stopPropagation()"
                >
                  @for (src of sourceOptions; track src.id; let idx = $index) {
                    <div class="menu-item-row" [style.--item-index]="idx < 8 ? idx : 7">
                      <button
                        type="button"
                        class="menu-item-btn"
                        role="menuitem"
                        [attr.aria-label]="getSourceAriaLabel(src) | transloco"
                        [title]="src.isConfigured ? (getSourceTooltip(src) | transloco) : ('shell.dropzone.comingSoon' | transloco)"
                        [class.is-unconfigured]="!src.isConfigured"
                        [disabled]="!src.isConfigured"
                        (pointerenter)="hoveredSourceId.set(src.id)"
                        (pointerleave)="hoveredSourceId.set(null)"
                        (focusin)="hoveredSourceId.set(src.id)"
                        (focusout)="hoveredSourceId.set(null)"
                        (click)="onSourceClick(src, $event)"
                      >
                        <span class="item-icon-circle">
                          @if (src.logo) {
                            <img [src]="src.logo" [alt]="src.label + ' logo'" class="item-brand-logo" />
                          } @else if (src.id === 'clipboard') {
                            <app-tool-mapped-icon toolId="clipboard" [size]="16" [active]="hoveredSourceId() === src.id" />
                          } @else {
                            <ts-icon [name]="src.icon" [size]="16" />
                          }
                        </span>
                        <span class="item-label">{{ getSourceLabel(src) | transloco }}</span>
                        @if (!src.isConfigured) {
                          <span class="item-badge-coming-soon">{{ 'file-converter.converter.comingSoon' | transloco }}</span>
                        }
                      </button>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- 2. Clear (Ghost button, trash icon) -->
            <button
              type="button"
              class="clear-all-header-btn"
              (click)="clear.emit()"
              [disabled]="isConverting()"
              [attr.title]="'file-converter.fileList.removeAllFilesTitle' | transloco"
              [attr.aria-label]="'file-converter.fileList.clearAllFilesAria' | transloco"
            >
              <ts-icon name="trash-2" [size]="13" />
              <span class="btn-text">{{ 'common.actions.clear' | transloco }}</span>
            </button>
          </div>
        </div>
      }

      <!-- Gallery Grid of File Cards -->
      <div class="image-gallery-grid" role="list">
        @for (file of files(); track file.fileId; let idx = $index) {
          <app-file-card
            [file]="file"
            [isOutputScreen]="isOutputScreen()"
            [positionIndex]="idx"
            [totalCount]="files().length"
            [showReorder]="showReorderControls()"
            (remove)="remove.emit($event)"
            (retry)="retry.emit($event)"
            (changeFormat)="changeFormat.emit($event)"
            (convert)="convertSingle.emit($event)"
            (customize)="customize.emit($event)"
            (rename)="rename.emit($event)"
            (move)="reorderFile.emit($event)"
            (preview)="preview.emit($event)"
            (save)="save.emit($event)"
            (share)="share.emit($event)"
            (convertAgain)="convertAgain.emit($event)"
          />
        }

        <!-- Dashed Add More Card in Grid with (n slots available) -->
        @if (files().length < maxFiles && !isConverting() && !isOutputScreen()) {
          <button
            type="button"
            class="add-tile-card"
            (click)="openPicker()"
            (keydown.enter)="openPicker()"
            (keydown.space)="openPicker(); $event.preventDefault()"
            [attr.title]="'file-converter.fileList.addMoreFilesTitle' | transloco"
            [attr.aria-label]="'file-converter.fileList.addMoreFilesTitle' | transloco"
          >
            <div class="add-circle-icon">
              <ts-icon name="plus" [size]="24" />
            </div>
            <span class="add-tile-text">{{ 'file-converter.fileList.addMore' | transloco }}</span>
          </button>
        }
      </div>

      <!-- Hidden Input for Adding Files -->
      <input
        #filePicker
        type="file"
        [accept]="acceptedMimes"
        multiple
        class="hidden-file-input"
        (change)="onFilesPicked($event)"
        aria-hidden="true"
        tabindex="-1"
      />
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      contain: style;
      --image-tile-width: 236px;
      --image-tile-height: var(--tool-thumb-height, 180px);
    }

    .workspace-stage {
      display: flex;
      flex-direction: column;
      gap: 0;
      min-width: 0;
      width: 100%;
      position: relative;
    }

    /* ── Stage Header Bar ── */
    .stage-header-bar {
      position: sticky;
      top: 8px;
      z-index: 40;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 8px 0;
      margin: 6px 0 16px 0;
      box-sizing: border-box;
      width: 100%;
      border-radius: 14px;
      background: transparent;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      border: 1px solid transparent;
      box-shadow: none;
      transition: background-color 200ms cubic-bezier(0.16, 1, 0.3, 1),
                  border-color 200ms cubic-bezier(0.16, 1, 0.3, 1),
                  box-shadow 200ms cubic-bezier(0.16, 1, 0.3, 1),
                  backdrop-filter 200ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    .stage-header-bar.is-scrolled {
      background: rgba(255, 255, 255, 0.88);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      border: 1px solid rgba(226, 232, 240, 0.9);
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
      padding: 10px 14px;
      margin: 6px 0 16px 0;
    }

    :host-context([data-theme="dark"]) .stage-header-bar.is-scrolled,
    [data-theme="dark"] .stage-header-bar.is-scrolled {
      background: rgba(24, 24, 27, 0.88);
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
    }

    .stage-title-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .stage-title {
      font-size: 24px;
      line-height: 32px;
      font-weight: 600;
      color: #0F172A;
      margin: 0;
      letter-spacing: -0.015em;
      outline: none;
      white-space: nowrap;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .stage-title,
    [data-theme="dark"] .stage-title {
      color: #FFFFFF;
    }

    .stage-count-badge {
      font-size: 12px;
      line-height: 24px;
      height: 24px;
      font-weight: 600;
      color: var(--tool-accent, #2563EB);
      padding: 0 10px;
      min-width: max-content;
      white-space: nowrap;
      flex-shrink: 0;
      border-radius: 999px;
      background: rgba(37, 99, 235, 0.08);
      border: 1px solid rgba(37, 99, 235, 0.22);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    :host-context([data-theme="dark"]) .stage-count-badge,
    [data-theme="dark"] .stage-count-badge {
      background: rgba(59, 130, 246, 0.14);
      border-color: rgba(59, 130, 246, 0.28);
      color: #60A5FA;
    }

    .stage-actions-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .add-images-split-wrapper {
      position: relative;
      display: inline-flex;
    }

    .add-files-btn-group {
      display: inline-flex;
      align-items: center;
      height: 36px;
      border-radius: 8px;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      color: #0F172A;
      box-sizing: border-box;
      overflow: hidden;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
    }

    :host-context([data-theme="dark"]) .add-files-btn-group,
    [data-theme="dark"] .add-files-btn-group {
      background: #1E293B;
      border-color: #334155;
      color: #F8FAFC;
    }

    .add-files-btn-group:hover:not(.is-disabled) {
      border-color: #94A3B8;
    }

    :host-context([data-theme="dark"]) .add-files-btn-group:hover:not(.is-disabled),
    [data-theme="dark"] .add-files-btn-group:hover:not(.is-disabled) {
      border-color: #475569;
    }

    .add-files-label-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 100%;
      padding: 0 10px 0 12px;
      background: transparent;
      border: none;
      color: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      outline: none;
      box-sizing: border-box;
    }

    .text-desktop {
      display: inline;
    }

    .text-mobile {
      display: none;
    }

    @media (max-width: 480px) {
      .text-desktop {
        display: none;
      }
      .text-mobile {
        display: inline;
      }
    }

    .add-files-chevron-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 100%;
      padding: 0 8px;
      border: none;
      border-left: 1px solid rgba(0, 0, 0, 0.08);
      background: transparent;
      color: inherit;
      cursor: pointer;
      outline: none;
      transition: background 0.15s ease;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .add-files-chevron-btn,
    [data-theme="dark"] .add-files-chevron-btn {
      border-left-color: rgba(255, 255, 255, 0.1);
    }

    .add-files-chevron-btn:hover {
      background: rgba(0, 0, 0, 0.04);
    }

    :host-context([data-theme="dark"]) .add-files-chevron-btn:hover,
    [data-theme="dark"] .add-files-chevron-btn:hover {
      background: rgba(255, 255, 255, 0.06);
    }

    .working-source-menu {
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      min-width: 230px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      padding: 6px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
      z-index: 60;
      display: flex;
      flex-direction: column;
      gap: 2px;
      transform-origin: top left;
      animation: fcAddMenuOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .working-source-menu.is-closing {
      animation: fcAddMenuClose var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    .add-files-chevron {
      transition: transform var(--ts-motion-chevron-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1));
    }

    .add-files-chevron.is-rotated {
      transform: rotate(180deg);
    }

    @keyframes fcAddMenuOpen {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
      to {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
    }

    @keyframes fcAddMenuClose {
      from {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
      to {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .working-source-menu,
      .working-source-menu .menu-item-row {
        animation: fcAddMenuReducedIn var(--ts-motion-reduced-dur, 80ms) linear forwards !important;
        transform: none !important;
      }
      .working-source-menu.is-closing {
        animation: fcAddMenuReducedOut var(--ts-motion-reduced-dur, 80ms) linear forwards !important;
        transform: none !important;
      }
      .add-files-chevron {
        transition-duration: 0ms !important;
      }
    }

    @keyframes fcAddMenuReducedIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes fcAddMenuReducedOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    :host-context([data-theme="dark"]) .working-source-menu,
    [data-theme="dark"] .working-source-menu {
      background: #1E293B;
      border-color: #334155;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.5);
    }

    .working-source-menu .menu-item-row {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      animation: fcAddMenuOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) backwards;
      animation-delay: calc(var(--item-index, 0) * var(--ts-motion-stagger, 20ms));
    }

    .working-source-menu.is-closing .menu-item-row {
      animation: none;
    }

    .working-source-menu .menu-item-btn {
      min-height: 44px;
      width: 100%;
      display: flex;
      align-items: center;
      padding: 0 12px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: #0F172A;
      cursor: pointer;
      gap: 12px;
      text-align: left;
      transition: background 0.15s ease, color 0.15s ease;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .working-source-menu .menu-item-btn,
    [data-theme="dark"] .working-source-menu .menu-item-btn {
      color: #F8FAFC;
    }

    .working-source-menu .menu-item-btn:hover:not(:disabled) {
      background: #F1F5F9;
    }

    :host-context([data-theme="dark"]) .working-source-menu .menu-item-btn:hover:not(:disabled),
    [data-theme="dark"] .working-source-menu .menu-item-btn:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.08);
    }

    .working-source-menu .menu-item-btn:disabled {
      cursor: not-allowed;
      opacity: 0.65;
    }

    .working-source-menu .item-icon-circle {
      width: 32px;
      height: 32px;
      border-radius: 9999px;
      background: #F8FAFC;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--tool-accent, #2563EB);
      flex-shrink: 0;
      transition: transform 0.15s ease;
    }

    :host-context([data-theme="dark"]) .working-source-menu .item-icon-circle,
    [data-theme="dark"] .working-source-menu .item-icon-circle {
      background: #0F172A;
      color: #60A5FA;
    }

    .working-source-menu .item-brand-logo {
      width: 18px;
      height: 18px;
      object-fit: contain;
      display: block;
    }

    .working-source-menu .item-label {
      font-size: 13px;
      font-weight: 500;
      flex: 1;
    }

    .item-badge-coming-soon {
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 4px;
      background: rgba(148, 163, 184, 0.2);
      color: #64748B;
      white-space: nowrap;
      margin-left: auto;
    }

    :host-context([data-theme="dark"]) .item-badge-coming-soon,
    [data-theme="dark"] .item-badge-coming-soon {
      background: rgba(148, 163, 184, 0.15);
      color: #94A3B8;
    }

    .clear-all-header-btn {
      height: 34px;
      padding: 0 12px;
      border-radius: 8px;
      background: transparent;
      border: 1px solid transparent;
      color: #64748B;
      font-size: 12.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s;
    }

    :host-context([data-theme="dark"]) .clear-all-header-btn,
    [data-theme="dark"] .clear-all-header-btn {
      color: #94A3B8;
    }

    .clear-all-header-btn:hover:not(:disabled) {
      color: #EF4444;
      background: rgba(239, 68, 68, 0.08);
    }

    /* ── Gallery Grid of File Cards (4 in a row desktop, responsive) ── */
    .image-gallery-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
      width: 100%;
      box-sizing: border-box;
      contain: layout;
    }

    @media (min-width: 1024px) {
      .image-gallery-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 16px;
      }
    }

    @media (min-width: 640px) and (max-width: 1023px) {
      .image-gallery-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 14px;
      }
    }

    @media (max-width: 639px) {
      .image-gallery-grid {
        grid-template-columns: 100% !important;
        gap: 12px !important;
      }
    }

    /* ── Dashed Add More Tile in Grid (Matches Image Compressor) ── */
    .add-tile-card {
      position: relative;
      width: 100%;
      min-height: 250px;
      border: 2px dashed #CBD5E1;
      border-radius: var(--ts-radius-card, 16px);
      background: #FFFFFF;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      overflow: hidden;
      transition: background-color 150ms ease, border-color 150ms ease;
      outline: none;
      padding: 16px;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .add-tile-card,
    [data-theme="dark"] .add-tile-card {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.16);
    }

    .add-tile-card:hover {
      border-color: var(--tool-accent, #2563EB);
      background-color: rgba(37, 99, 235, 0.04);
    }

    :host-context([data-theme="dark"]) .add-tile-card:hover,
    [data-theme="dark"] .add-tile-card:hover {
      border-color: var(--tool-accent, #3B82F6);
      background-color: rgba(59, 130, 246, 0.06);
    }

    .add-tile-card:focus-visible {
      outline: 2px solid var(--tool-accent, #2563EB);
      outline-offset: 2px;
    }

    :host-context([data-theme="dark"]) .add-tile-card:focus-visible,
    [data-theme="dark"] .add-tile-card:focus-visible {
      outline-color: var(--tool-accent, #3B82F6);
    }

    .add-circle-icon {
      width: 46px;
      height: 46px;
      border-radius: 50%;
      background: rgba(37, 99, 235, 0.08);
      border: 1px solid rgba(37, 99, 235, 0.22);
      color: var(--tool-accent, #2563EB);
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background-color 150ms ease, color 150ms ease;
    }

    :host-context([data-theme="dark"]) .add-circle-icon,
    [data-theme="dark"] .add-circle-icon {
      background: rgba(59, 130, 246, 0.14);
      border-color: rgba(59, 130, 246, 0.28);
      color: #60A5FA;
    }

    .add-tile-card:hover .add-circle-icon {
      background: var(--tool-accent, #2563EB);
      color: #FFFFFF;
    }

    :host-context([data-theme="dark"]) .add-tile-card:hover .add-circle-icon,
    [data-theme="dark"] .add-tile-card:hover .add-circle-icon {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    .add-tile-text {
      font-size: 13.5px;
      font-weight: 700;
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .add-tile-text,
    [data-theme="dark"] .add-tile-text {
      color: #FFFFFF;
    }

    .add-tile-subtext {
      font-size: 11px;
      color: #64748B;
      text-align: center;
    }

    :host-context([data-theme="dark"]) .add-tile-subtext,
    [data-theme="dark"] .add-tile-subtext {
      color: #94A3B8;
    }

    .hidden-file-input {
      display: none;
    }
  `]
})
export class FileListComponent implements AfterViewInit, OnDestroy {
  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly cloudClipboard = inject(CloudClipboardService, { optional: true });

  readonly files = input.required<FileJobItem[]>();
  readonly isConverting = input<boolean>(false);
  readonly isOutputScreen = input<boolean>(false);

  readonly addFiles = output<File[]>();
  readonly remove = output<string>();
  readonly retry = output<string>();
  readonly changeFormat = output<string>();
  readonly convertSingle = output<string>();
  readonly customize = output<string>();
  readonly clear = output<void>();
  readonly showReorderControls = input<boolean>(false);
  readonly rename = output<{ fileId: string; newBaseName: string }>();
  readonly reorderFile = output<{ fileId: string; direction: 'up' | 'down' }>();
  readonly preview = output<string>();
  readonly save = output<string>();
  readonly share = output<string>();
  readonly convertAgain = output<string>();

  @ViewChild('filePicker') filePicker?: ElementRef<HTMLInputElement>;

  readonly maxFiles = DOCUMENT_CONVERTER_CONFIG.maxBatchFiles;
  readonly acceptedMimes = DOCUMENT_CONVERTER_CONFIG.supportedInputExtensions.map(e => `.${e}`).join(',');

  readonly isAddMenuOpen = signal<boolean>(false);
  readonly isHeaderScrolled = signal<boolean>(false);
  readonly hoveredSourceId = signal<string | null>(null);
  private scrollCleanups: (() => void)[] = [];

  ngAfterViewInit(): void {
    this.ngZone.runOutsideAngular(() => {
      const onScroll = () => {
        const sc = document.querySelector('.ts-main-scroll-container');
        const st = sc ? sc.scrollTop : (typeof window !== 'undefined' ? (window.scrollY || document.documentElement.scrollTop || 0) : 0);
        const scrolled = st > 12;
        if (this.isHeaderScrolled() !== scrolled) {
          this.ngZone.run(() => {
            this.isHeaderScrolled.set(scrolled);
            this.cdr.markForCheck();
          });
        }
      };

      const sc = document.querySelector('.ts-main-scroll-container');
      if (sc) {
        sc.addEventListener('scroll', onScroll, { passive: true });
        this.scrollCleanups.push(() => sc.removeEventListener('scroll', onScroll));
        onScroll();
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('scroll', onScroll, { passive: true });
        this.scrollCleanups.push(() => window.removeEventListener('scroll', onScroll));
      }
    });
  }

  ngOnDestroy(): void {
    for (const cleanup of this.scrollCleanups) {
      cleanup();
    }
    this.scrollCleanups = [];
  }

  get sourceOptions() {
    const driveReady = Boolean(this.cloudGoogleDrive?.isPickerConfigured());
    const dbxReady = Boolean(this.cloudDropbox?.isConfigured());
    return [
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
        tooltip: driveReady ? 'Import files from Google Drive' : 'Google Drive setup required',
        logo: SOURCE_ICONS.googleDrive,
        icon: 'google-drive',
        isConfigured: driveReady
      },
      {
        id: 'dropbox',
        label: 'Dropbox',
        ariaLabel: 'Add from Dropbox',
        tooltip: dbxReady ? 'Import files from Dropbox' : 'Dropbox setup required',
        logo: SOURCE_ICONS.dropbox,
        icon: 'dropbox',
        isConfigured: dbxReady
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
  }

  getSourceLabel(src: { id: string; label: string }): string {
    if (src.id === 'device') return 'common.sources.thisDevice';
    if (src.id === 'drive') return 'common.sources.googleDrive';
    if (src.id === 'dropbox') return 'common.sources.dropbox';
    if (src.id === 'clipboard') return 'common.sources.clipboard';
    return src.label;
  }

  getSourceAriaLabel(src: { id: string; ariaLabel: string }): string {
    if (src.id === 'device') return 'common.sources.thisDeviceUploadAria';
    if (src.id === 'drive') return 'common.sources.googleDriveAddAria';
    if (src.id === 'dropbox') return 'common.sources.dropboxAddAria';
    if (src.id === 'clipboard') return 'common.sources.clipboardPasteAria';
    return src.ariaLabel;
  }

  getSourceTooltip(src: { id: string; tooltip: string }): string {
    if (src.id === 'device') return 'common.sources.thisDeviceTooltip';
    if (src.id === 'drive') return 'common.sources.googleDriveTooltip';
    if (src.id === 'dropbox') return 'common.sources.dropboxTooltip';
    if (src.id === 'clipboard') return 'common.sources.clipboardPasteTooltip';
    return src.tooltip;
  }

  readonly availableSlots = computed<number>(() => {
    return Math.max(0, this.maxFiles - this.files().length);
  });

  readonly headingTitle = computed<string>(() => {
    const list = this.files();
    if (list.length === 0) return 'Files to Convert';

    const exts = list.map(f => (f.sourceFormat || '').toLowerCase());
    const isImage = (e: string) => ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'heic', 'svg', 'bmp', 'tiff', 'heif'].includes(e);
    const isDoc = (e: string) => ['doc', 'docx', 'odt', 'rtf', 'txt', 'pages', 'epub'].includes(e);
    const isSheet = (e: string) => ['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers'].includes(e);
    const isPres = (e: string) => ['ppt', 'pptx', 'odp', 'key'].includes(e);

    if (exts.every(e => e === 'pdf')) return 'PDFs to Convert';
    if (exts.every(isDoc)) return 'Documents to Convert';
    if (exts.every(isSheet)) return 'Spreadsheets to Convert';
    if (exts.every(isPres)) return 'Presentations to Convert';
    if (exts.every(isImage)) return 'Images to Convert';

    return 'Files to Convert';
  });

  readonly isAddMenuClosing = signal<boolean>(false);
  private addMenuCloseTimer: ReturnType<typeof setTimeout> | null = null;

  private isReducedMotion(): boolean {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  toggleAddMenu(event: Event): void {
    event.stopPropagation();
    if (this.isAddMenuOpen()) {
      this.closeAddMenu();
    } else {
      if (this.addMenuCloseTimer) {
        clearTimeout(this.addMenuCloseTimer);
        this.addMenuCloseTimer = null;
      }
      this.isAddMenuClosing.set(false);
      this.isAddMenuOpen.set(true);
    }
  }

  closeAddMenu(immediate = false): void {
    if (!this.isAddMenuOpen() && !this.isAddMenuClosing()) return;
    if (immediate) {
      if (this.addMenuCloseTimer) clearTimeout(this.addMenuCloseTimer);
      this.addMenuCloseTimer = null;
      this.isAddMenuClosing.set(false);
      this.isAddMenuOpen.set(false);
      return;
    }
    this.isAddMenuOpen.set(false);
    this.isAddMenuClosing.set(true);
    if (this.addMenuCloseTimer) clearTimeout(this.addMenuCloseTimer);
    this.addMenuCloseTimer = setTimeout(() => {
      this.isAddMenuClosing.set(false);
      this.addMenuCloseTimer = null;
    }, this.isReducedMotion() ? 80 : 240);
  }

  async onSourceClick(src: any, event: Event): Promise<void> {
    event.stopPropagation();
    if (!src.isConfigured) return;
    this.closeAddMenu(true);
    if (src.id === 'clipboard' && this.cloudClipboard) {
      const imported = await this.cloudClipboard.openImportPicker({
        title: 'Import files from Clipboard',
        multiple: true
      });
      if (imported.length > 0) this.addFiles.emit(imported);
      return;
    }
    if (src.id === 'drive' && this.cloudGoogleDrive) {
      const imported = await this.cloudGoogleDrive.openImportPicker({
        title: 'Import files from Google Drive',
        multiple: true
      });
      if (imported.length > 0) this.addFiles.emit(imported);
      return;
    }
    if (src.id === 'dropbox' && this.cloudDropbox) {
      const imported = await this.cloudDropbox.openImportPicker({
        title: 'Import files from Dropbox',
        multiple: true
      });
      if (imported.length > 0) this.addFiles.emit(imported);
      return;
    }
    this.openPicker();
  }

  openPicker(): void {
    this.closeAddMenu(true);
    this.filePicker?.nativeElement.click();
  }

  onFilesPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.addFiles.emit(Array.from(input.files));
      input.value = '';
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isAddMenuOpen()) {
      this.closeAddMenu();
    }
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.isAddMenuOpen()) {
      this.closeAddMenu();
    }
  }
}
