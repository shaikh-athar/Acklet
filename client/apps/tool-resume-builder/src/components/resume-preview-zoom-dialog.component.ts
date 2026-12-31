// apps/tool-resume-builder/src/components/resume-preview-zoom-dialog.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { HlmBadgeImports, HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';
import type {
  CountryCode,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from '@acklet/shared/resume';
import { ResumePreviewComponent } from './resume-preview.component';

@Component({
  selector: 'app-resume-preview-zoom-dialog',
  standalone: true,
  imports: [CommonModule, HlmBadgeImports, HlmButtonImports, TsIconComponent, ResumePreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rendered()) {
      <div
        #backdropEl
        class="rb-zoom-backdrop"
        [class.is-closing]="closing()"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rb-zoom-title"
        (click)="requestClose()"
      >
        <div
          #dialogShell
          class="rb-zoom-shell"
          [class.is-closing]="closing()"
          (click)="$event.stopPropagation()"
        >
          <header class="rb-zoom-header">
            <div class="rb-zoom-title-group">
              <div class="rb-zoom-title-row">
                <h2 id="rb-zoom-title" class="rb-zoom-title">Full-size preview</h2>
                <span hlmBadge variant="secondary">{{ template().name }}</span>
                <span hlmBadge variant="outline">
                  {{ pageSize() === 'a4' ? 'A4' : 'US Letter' }}
                </span>
              </div>
            </div>

            <button
              #closeBtn
              id="rb-zoom-close"
              type="button"
              hlmBtn
              variant="outline"
              size="sm"
              class="rb-zoom-close-btn"
              aria-label="Close full-size preview"
              (click)="requestClose()"
            >
              <ts-icon name="x" [size]="15" tone="inherit" />
              Close
            </button>
          </header>

          <div class="rb-zoom-stage" data-testid="zoom-dialog-body">
            <div class="rb-zoom-sheet-pad">
              <app-resume-preview
                [data]="data()"
                [template]="template()"
                [accent]="accent()"
                [pageSize]="pageSize()"
                [country]="country()"
                [sectionOrder]="sectionOrder()"
                [photoDataUrl]="photoDataUrl()"
                [showFullUrls]="showFullUrls()"
                [zoomMode]="zoomMode()"
                [pageGapPx]="24"
                [minWidthPx]="160"
              />
            </div>
          </div>

          <footer class="rb-zoom-footer" aria-label="Preview zoom controls">
            <span class="rb-zoom-hint">View only</span>
            <div class="rb-zoom-controls" role="group" aria-label="Zoom level">
              <button
                type="button"
                class="rb-zoom-btn"
                [class.is-active]="zoomMode() === 'fit'"
                (click)="zoomMode.set('fit')"
              >
                Fit width
              </button>
              <button
                type="button"
                class="rb-zoom-btn"
                [class.is-active]="zoomMode() === 1"
                (click)="zoomMode.set(1)"
              >
                100%
              </button>
              <button
                type="button"
                class="rb-zoom-btn"
                [class.is-active]="zoomMode() === 0.75"
                (click)="zoomMode.set(0.75)"
              >
                75%
              </button>
            </div>
          </footer>
        </div>
      </div>
    }
  `,
  styles: [`
    .rb-zoom-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10050;
      background: rgba(2, 6, 23, 0.62);
      backdrop-filter: blur(6px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      animation: rbZoomFadeIn 200ms ease-out forwards;
    }

    .rb-zoom-backdrop.is-closing {
      animation: rbZoomFadeOut 200ms ease-in forwards;
    }

    .rb-zoom-shell {
      width: 100%;
      max-width: min(920px, calc(100vw - 24px));
      max-height: calc(100dvh - 48px);
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text);
      display: flex;
      flex-direction: column;
      overflow: visible;
      box-shadow: 0 24px 56px rgba(15, 23, 42, 0.34);
      animation: rbZoomScaleIn 220ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    .rb-zoom-shell.is-closing {
      animation: rbZoomScaleOut 200ms ease-in forwards;
    }

    .rb-zoom-header {
      position: sticky;
      top: 0;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      border-top-left-radius: var(--ts-radius-card, 16px);
      border-top-right-radius: var(--ts-radius-card, 16px);
      background: var(--shell-card, var(--surface));
      flex-shrink: 0;
    }

    .rb-zoom-title-group {
      display: flex;
      align-items: center;
      min-width: 0;
    }

    .rb-zoom-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-zoom-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-zoom-close-btn {
      flex-shrink: 0;
    }

    .rb-zoom-stage {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: auto;
      overscroll-behavior: contain;
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .rb-zoom-sheet-pad {
      padding: 20px 16px;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }

    .rb-zoom-footer {
      position: sticky;
      bottom: 0;
      z-index: 2;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px;
      border-top: 1px solid var(--border);
      border-bottom-left-radius: var(--ts-radius-card, 16px);
      border-bottom-right-radius: var(--ts-radius-card, 16px);
      background: var(--shell-card, var(--surface));
      flex-shrink: 0;
    }

    .rb-zoom-hint {
      font-size: 12px;
      color: var(--text-2);
    }

    .rb-zoom-controls {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .rb-zoom-btn {
      padding: 5px 11px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text-2);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .rb-zoom-btn.is-active {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    @keyframes rbZoomFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes rbZoomFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes rbZoomScaleIn {
      from { opacity: 0; transform: scale(0.97); }
      to { opacity: 1; transform: scale(1); }
    }

    @keyframes rbZoomScaleOut {
      from { opacity: 1; transform: scale(1); }
      to { opacity: 0; transform: scale(0.97); }
    }

    @media (max-width: 640px) {
      .rb-zoom-backdrop {
        padding: 16px 8px;
      }

      .rb-zoom-shell {
        max-width: calc(100vw - 16px);
        max-height: calc(100dvh - 48px);
      }

      .rb-zoom-sheet-pad {
        padding: 12px 10px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-zoom-backdrop,
      .rb-zoom-backdrop.is-closing,
      .rb-zoom-shell,
      .rb-zoom-shell.is-closing {
        animation: none !important;
      }
    }
  `],
})
export class ResumePreviewZoomDialogComponent implements OnDestroy {
  private readonly destroyRef = inject(DestroyRef);
  private readonly doc = inject(DOCUMENT);

  @ViewChild('backdropEl') backdropEl?: ElementRef<HTMLElement>;
  @ViewChild('dialogShell') dialogShell?: ElementRef<HTMLElement>;
  @ViewChild('closeBtn', { read: ElementRef }) closeBtn?: ElementRef<HTMLButtonElement>;

  readonly open = input<boolean>(false);
  readonly data = input.required<ResumeData>();
  readonly template = input.required<ResumeTemplateSpec>();
  readonly accent = input.required<ResumeAccentSpec>();
  readonly pageSize = input<ResumePageSize | undefined>(undefined);
  readonly country = input<CountryCode>('US');
  readonly sectionOrder = input<ResumeSectionKey[] | null>(null);
  readonly photoDataUrl = input<string>('');
  readonly showFullUrls = input<boolean>(false);

  readonly closed = output<void>();

  readonly zoomMode = signal<'fit' | 1 | 0.75>('fit');
  readonly rendered = signal(false);
  readonly closing = signal(false);

  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private previouslyFocused: HTMLElement | null = null;
  private portaledBackdrop: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const shouldOpen = this.open();
      if (this.closeTimer) {
        clearTimeout(this.closeTimer);
        this.closeTimer = null;
      }

      if (shouldOpen) {
        if (!this.rendered()) {
          this.previouslyFocused =
            typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
          this.closing.set(false);
          this.rendered.set(true);
          setTimeout(() => {
            const el = this.backdropEl?.nativeElement;
            if (el && this.doc?.body && el.parentElement !== this.doc.body) {
              this.doc.body.appendChild(el);
              this.portaledBackdrop = el;
            }
            this.closeBtn?.nativeElement?.focus();
          }, 10);
        }
      } else if (this.rendered()) {
        this.finishClose();
      }
    });

    this.destroyRef.onDestroy(() => {
      if (this.closeTimer) clearTimeout(this.closeTimer);
    });
  }

  ngOnDestroy(): void {
    this.detachPortal();
  }

  private detachPortal(): void {
    if (this.portaledBackdrop && this.portaledBackdrop.parentNode) {
      this.portaledBackdrop.parentNode.removeChild(this.portaledBackdrop);
    }
    this.portaledBackdrop = null;
  }

  private prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  requestClose(): void {
    if (!this.rendered() || this.closing()) return;
    if (this.prefersReducedMotion()) {
      this.finishClose();
      this.closed.emit();
      return;
    }
    this.closing.set(true);
    this.closeTimer = setTimeout(() => {
      this.finishClose();
      this.closed.emit();
    }, 200);
  }

  private finishClose(): void {
    this.detachPortal();
    this.closing.set(false);
    this.rendered.set(false);
    const target = this.previouslyFocused;
    this.previouslyFocused = null;
    if (target && typeof target.focus === 'function') {
      setTimeout(() => target.focus(), 0);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (!this.rendered()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.requestClose();
      return;
    }
    if (event.key !== 'Tab') return;

    const shell = this.dialogShell?.nativeElement;
    if (!shell) return;
    const focusables = Array.from(
      shell.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      )
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (!active || active === first || !shell.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !shell.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }
}
