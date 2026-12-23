// apps/tool-pdf/src/components/pdf-system-preview-overlay.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  HostListener,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';

import { TranslocoPipe } from '@jsverse/transloco';
export interface PdfSystemPreviewTarget {
  title: string;
  url: string;
  safeUrl: SafeResourceUrl | string;
  byteLength: number;
}

/**
 * Reusable controller managing in-memory PDF preview ObjectURLs and smooth exit transitions.
 * Shared across Merge, Split, and Compress pages with zero server uploads or persistent storage.
 */
export class PdfSystemPreviewController {
  readonly activePreview = signal<PdfSystemPreviewTarget | null>(null);
  readonly isClosing = signal<boolean>(false);

  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private objectUrls: string[] = [];

  constructor(private readonly sanitizer: DomSanitizer | null = null) {}

  open(bytes: Uint8Array, title: string): void {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.isClosing.set(false);

    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const objectUrl = URL.createObjectURL(blob);
    this.objectUrls.push(objectUrl);

    const safeUrl = this.sanitizer
      ? this.sanitizer.bypassSecurityTrustResourceUrl(objectUrl)
      : objectUrl;
    this.activePreview.set({
      title,
      url: objectUrl,
      safeUrl,
      byteLength: bytes.byteLength
    });
  }

  close(): void {
    if (!this.activePreview() || this.isClosing()) return;
    this.isClosing.set(true);
    this.closeTimer = setTimeout(() => {
      this.closeImmediate();
    }, 190);
  }

  closeImmediate(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.isClosing.set(false);
    this.revokeAllUrls();
  }

  destroy(): void {
    this.closeImmediate();
  }

  private revokeAllUrls(): void {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of this.objectUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke failures in constrained test environments
        }
      }
    }
    this.objectUrls = [];
    this.activePreview.set(null);
  }
}

@Component({
  selector: 'app-pdf-system-preview-overlay',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (preview(); as item) {
      <div
        class="pdf-preview-backdrop"
        [class.is-closing]="isClosing()"
        [class.is-mobile-fullscreen]="fullScreenMobile()"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'Preview ' + item.title"
        (click)="closed.emit()"
      >
        <div class="pdf-preview-dialog" (click)="$event.stopPropagation()">
          <header class="pdf-preview-header">
            <div class="pdf-preview-title-group">
              <ts-icon name="file-text" [size]="16" />
              <h3 class="pdf-preview-title" [title]="item.title">{{ item.title }}</h3>
              <span class="pdf-preview-meta-pill">{{ formatSize(item.byteLength) }}</span>
            </div>

            <button
              type="button"
              hlmBtn variant="ghost"
              size="icon-sm"
              class="pdf-preview-close-btn"
              [attr.aria-label]="'pdf.pdfSystemPreviewOverlay.closePreviewAria' | transloco"
              [attr.title]="'pdf.pdfSystemPreviewOverlay.closeEscTitle' | transloco"
              (click)="closed.emit()"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </header>

          <div class="pdf-preview-frame-body">
            <iframe
              class="pdf-system-frame"
              [src]="item.safeUrl"
              [title]="'PDF preview of ' + item.title"
            ></iframe>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .pdf-preview-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1200;
      background: rgba(15, 23, 42, 0.56);
      -webkit-backdrop-filter: blur(8px);
      backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      animation: pdfModalBackdropIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .pdf-preview-backdrop.is-closing {
      animation: pdfModalBackdropOut 190ms cubic-bezier(0.4, 0, 1, 1) forwards;
      pointer-events: none;
    }

    .pdf-preview-dialog {
      width: min(1040px, 95vw);
      height: min(88vh, 880px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border-radius: var(--shell-radius, 20px);
      background: var(--ts-surface-raised, #FFFFFF);
      box-shadow: var(--ts-edge), 0 24px 60px rgba(15, 23, 42, 0.35);
      animation: pdfModalCardIn 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .pdf-preview-backdrop.is-closing .pdf-preview-dialog {
      animation: pdfModalCardOut 190ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    :host-context([data-theme="dark"]) .pdf-preview-dialog,
    [data-theme="dark"] .pdf-preview-dialog {
      background: #14161D;
      box-shadow: var(--ts-edge), 0 24px 60px rgba(0, 0, 0, 0.65);
    }

    .pdf-preview-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .pdf-preview-header,
    [data-theme="dark"] .pdf-preview-header {
      border-bottom-color: rgba(255, 255, 255, 0.1);
    }

    .pdf-preview-title-group {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .pdf-preview-title {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text, #0F172A);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    :host-context([data-theme="dark"]) .pdf-preview-title,
    [data-theme="dark"] .pdf-preview-title {
      color: #F8FAFC;
    }

    .pdf-preview-meta-pill {
      font-size: 12px;
      font-weight: 600;
      padding: 2px 9px;
      border-radius: 999px;
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
      color: var(--tool-accent, #2563EB);
      flex-shrink: 0;
    }

    .pdf-preview-close-btn {
      background: transparent !important;
      color: var(--text-3, #64748B) !important;
    }

    .pdf-preview-close-btn:hover,
    .pdf-preview-close-btn:focus-visible {
      background: transparent !important;
      color: #EF4444 !important;
      box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.16) !important;
      outline: none !important;
    }

    .pdf-preview-frame-body {
      flex: 1;
      min-height: 0;
      background: #525659;
    }

    .pdf-system-frame {
      width: 100%;
      height: 100%;
      border: none;
      display: block;
    }

    @keyframes pdfModalBackdropIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes pdfModalBackdropOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes pdfModalCardIn {
      from { opacity: 0; transform: scale(0.96) translateY(10px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }

    @keyframes pdfModalCardOut {
      from { opacity: 1; transform: scale(1) translateY(0); }
      to { opacity: 0; transform: scale(0.96) translateY(8px); }
    }

    @media (max-width: 640px) {
      .pdf-preview-backdrop.is-mobile-fullscreen {
        padding: 0;
      }

      .pdf-preview-backdrop.is-mobile-fullscreen .pdf-preview-dialog {
        width: 100vw;
        width: 100dvw;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
      }

      .pdf-preview-backdrop.is-mobile-fullscreen .pdf-preview-close-btn {
        min-width: 44px;
        min-height: 44px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pdf-preview-backdrop,
      .pdf-preview-dialog {
        animation: none !important;
      }
    }
  `]
})
export class PdfSystemPreviewOverlayComponent {
  readonly preview = input<PdfSystemPreviewTarget | null>(null);
  readonly isClosing = input<boolean>(false);
  readonly fullScreenMobile = input<boolean>(false);
  readonly closed = output<void>();

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.preview()) {
      this.closed.emit();
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }
}
