import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { LanguageService, SupportedLocale } from '@acklet/tool-shell';

import { TranslocoPipe } from '@jsverse/transloco';
/**
 * Shared Portal & Workspace "More" grid menu housing the single Language entry
 * so the language dropdown stays out of navbars across the platform.
 */
@Component({
  selector: 'app-portal-more-menu',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pmm-wrap">
      <button
        #triggerBtn
        type="button"
        class="pmm-trigger"
        [class.is-active]="isOpen()"
        [attr.aria-label]="langSvc.translate('shell.nav.menu')"
        [attr.title]="langSvc.translate('shell.nav.menu')"
        aria-haspopup="dialog"
        [attr.aria-expanded]="isOpen()"
        (click)="toggle($event)"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect width="7" height="7" x="3" y="3" rx="1.5" />
          <rect width="7" height="7" x="14" y="3" rx="1.5" />
          <rect width="7" height="7" x="14" y="14" rx="1.5" />
          <rect width="7" height="7" x="3" y="14" rx="1.5" />
        </svg>
      </button>

      @if (isOpen()) {
        <div
          class="pmm-popover"
          role="dialog"
          aria-modal="false"
          [attr.aria-label]="view() === 'languages' ? langSvc.translate('shell.drawer.languagesTitle') : langSvc.translate('shell.nav.menu')"
          (click)="$event.stopPropagation()"
        >
          <div class="pmm-header">
            <div class="pmm-header-left">
              @if (view() === 'languages') {
                <button
                  type="button"
                  class="pmm-icon-btn"
                  [attr.aria-label]="langSvc.translate('shell.drawer.back')"
                  (click)="view.set('root')"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <span class="pmm-title">{{ langSvc.translate('shell.drawer.languagesTitle') }}</span>
              } @else {
                <span class="pmm-title">{{ langSvc.translate('shell.nav.menu') }}</span>
              }
            </div>
            <button
              type="button"
              class="pmm-icon-btn"
              [attr.aria-label]="langSvc.translate('shell.drawer.shortcutClose')"
              (click)="close()"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          @if (view() === 'root') {
            <div class="pmm-root-list" role="menu">
              <button
                type="button"
                role="menuitem"
                class="pmm-entry-btn"
                (click)="view.set('languages')"
              >
                <span class="pmm-entry-left">
                  <span class="pmm-entry-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
                      <path d="M2 12h20" />
                    </svg>
                  </span>
                  <span class="pmm-entry-copy">
                    <span class="pmm-entry-label">{{ langSvc.translate('shell.drawer.languagesTitle') }}</span>
                    <span class="pmm-entry-desc">{{ langSvc.translate('shell.drawer.languagesDesc') }}</span>
                  </span>
                </span>
                <span class="pmm-entry-right">
                  <span class="pmm-lang-badge">{{ langSvc.activeLanguage().code.toUpperCase() }}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
              </button>
            </div>
          } @else {
            <div
              class="pmm-lang-list"
              role="radiogroup"
              [attr.aria-label]="langSvc.translate('shell.drawer.languagesTitle')"
            >
              @for (lang of langSvc.visibleLanguages(); track lang.code) {
                <button
                  type="button"
                  role="radio"
                  class="pmm-lang-item"
                  [class.is-active]="langSvc.locale() === lang.code"
                  [attr.aria-checked]="langSvc.locale() === lang.code"
                  (click)="selectLanguage(lang.code)"
                >
                  <span class="pmm-lang-names">
                    <span class="pmm-lang-native">{{ lang.nativeName }}</span>
                    <span class="pmm-lang-en">{{ lang.name }}</span>
                  </span>
                  @if (langSvc.locale() === lang.code) {
                    <svg class="pmm-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  }
                </button>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .pmm-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
    }

    .pmm-trigger {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: 1px solid transparent;
      color: var(--color-neutral-400);
      cursor: pointer;
      transition: color 160ms ease, background-color 160ms ease, border-color 160ms ease;
    }

    .pmm-trigger:hover,
    .pmm-trigger.is-active {
      color: var(--color-brand-500);
      background: var(--color-nav-hover-bg);
      border-color: var(--border-soft);
    }

    .pmm-trigger:focus-visible {
      outline: 2px solid var(--color-brand-500);
      outline-offset: 2px;
    }

    .pmm-popover {
      position: absolute;
      top: calc(100% + 10px);
      right: 0;
      width: 300px;
      max-width: min(320px, calc(100vw - 24px));
      padding: 10px;
      border-radius: 16px;
      background: var(--color-surface-900);
      border: 1px solid var(--border-medium);
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.22);
      color: var(--color-neutral-50);
      z-index: 260;
    }

    .pmm-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 4px 8px;
      border-bottom: 1px solid var(--border-soft);
      margin-bottom: 8px;
    }

    .pmm-header-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .pmm-title {
      font-size: 13px;
      font-weight: 700;
      color: var(--color-neutral-50);
    }

    .pmm-icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--color-neutral-400);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .pmm-icon-btn:hover {
      background: var(--surface-hover);
      color: var(--color-neutral-50);
    }

    .pmm-entry-btn {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px;
      border-radius: 12px;
      border: 1px solid var(--border-soft);
      background: var(--color-surface-800);
      color: var(--color-neutral-50);
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .pmm-entry-btn:hover {
      border-color: var(--color-brand-500);
      background: var(--color-nav-hover-bg);
    }

    .pmm-entry-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .pmm-entry-icon {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--color-nav-hover-bg);
      color: var(--color-brand-500);
      flex-shrink: 0;
    }

    .pmm-entry-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .pmm-entry-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--color-neutral-50);
    }

    .pmm-entry-desc {
      font-size: 11.5px;
      color: var(--color-neutral-400);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .pmm-entry-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--color-neutral-400);
      flex-shrink: 0;
    }

    .pmm-lang-badge {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: var(--color-brand-500);
      color: #ffffff;
    }

    .pmm-lang-list {
      max-height: 300px;
      overflow-y: auto;
      display: grid;
      grid-template-columns: 1fr;
      gap: 4px;
      padding-right: 2px;
    }

    .pmm-lang-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--color-neutral-100);
      cursor: pointer;
      text-align: left;
      font-family: inherit;
      transition: background-color 140ms ease, border-color 140ms ease;
    }

    .pmm-lang-item:hover {
      background: var(--surface-hover);
      border-color: var(--border-soft);
    }

    .pmm-lang-item.is-active {
      background: var(--color-nav-active-bg);
      border-color: var(--color-brand-500);
    }

    .pmm-lang-names {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .pmm-lang-native {
      font-size: 13px;
      font-weight: 600;
      color: var(--color-neutral-50);
    }

    .pmm-lang-en {
      font-size: 11px;
      color: var(--color-neutral-400);
    }

    .pmm-check {
      color: var(--color-brand-500);
      flex-shrink: 0;
    }
  `],
})
export class PortalMoreMenuComponent {
  readonly langSvc = inject(LanguageService);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  readonly triggerBtn = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');

  readonly isOpen = signal(false);
  readonly view = signal<'root' | 'languages'>('root');

  toggle(event?: Event): void {
    event?.stopPropagation();
    if (this.isOpen()) {
      this.close();
    } else {
      this.view.set('root');
      this.isOpen.set(true);
    }
  }

  close(restoreFocus = false): void {
    this.isOpen.set(false);
    this.view.set('root');
    if (restoreFocus) {
      this.triggerBtn()?.nativeElement.focus();
    }
  }

  async selectLanguage(code: SupportedLocale): Promise<void> {
    await this.langSvc.setLanguage(code);
    this.close(true);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    if (!this.hostRef.nativeElement.contains(event.target as Node)) {
      this.close(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.close(true);
    }
  }
}
