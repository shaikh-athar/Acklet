// packages/tool-shell/src/components/topbar/ts-language-switcher.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { LanguageService } from '../../services/language.service';
import { SupportedLocale } from '../../i18n/languages.config';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-language-switcher',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-lang-wrap" [class.is-portal-dark]="tone() === 'portal'">
      <button
        #triggerBtn
        type="button"
        class="ts-lang-trigger"
        [class.is-open]="isOpen()"
        [attr.aria-label]="triggerAriaLabel()"
        [attr.title]="languageService.activeLanguage().nativeName"
        aria-haspopup="listbox"
        [attr.aria-expanded]="isOpen()"
        (click)="toggleMenu($event)"
        (keydown.arrowdown)="openAndFocus(0, $event)"
      >
        <svg
          class="ts-lang-globe"
          viewBox="0 0 24 24"
          width="15"
          height="15"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
          <path d="M2 12h20" />
        </svg>
        <span class="ts-lang-code">{{ shortCode() }}</span>
        <svg
          class="ts-lang-caret"
          [class.is-rotated]="isOpen()"
          viewBox="0 0 24 24"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      @if (isOpen()) {
        <div
          class="ts-lang-popover"
          role="listbox"
          [attr.aria-label]="languageService.translate('shell.drawer.languagesTitle')"
          (keydown)="onListKeydown($event)"
        >
          <div class="ts-lang-popover-header">
            <span>{{ languageService.translate('shell.drawer.languagesTitle') }}</span>
            @if (languageService.isLoading()) {
              <span class="ts-lang-loading">{{ languageService.translate('shell.drawer.loadingLanguage') }}</span>
            }
          </div>
          <div class="ts-lang-grid">
            @for (lang of languageService.languages; track lang.code; let idx = $index) {
              <button
                #optionBtn
                type="button"
                role="option"
                class="ts-lang-option"
                [class.is-active]="languageService.locale() === lang.code"
                [attr.aria-selected]="languageService.locale() === lang.code"
                [attr.data-code]="lang.code"
                (click)="selectLanguage(lang.code)"
              >
                <span class="ts-lang-option-names">
                  <span class="ts-lang-native">{{ lang.nativeName }}</span>
                  <span class="ts-lang-en">{{ lang.name }}</span>
                </span>
                @if (languageService.locale() === lang.code) {
                  <svg
                    class="ts-lang-check"
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                }
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      position: relative;
      flex-shrink: 0;
    }

    .ts-lang-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
    }

    .ts-lang-trigger {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 34px;
      padding: 0 10px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, rgba(113, 113, 122, 0.24));
      background: var(--bg-surface, rgba(255, 255, 255, 0.72));
      color: var(--text, #18181b);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
    }

    .ts-lang-trigger:hover,
    .ts-lang-trigger.is-open {
      background: var(--bg-hover, rgba(37, 99, 235, 0.08));
      border-color: var(--accent, #2563EB);
      color: var(--accent, #2563EB);
    }

    .ts-lang-trigger:focus-visible {
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: 2px;
    }

    .is-portal-dark .ts-lang-trigger {
      background: rgba(255, 255, 255, 0.08);
      border-color: rgba(255, 255, 255, 0.16);
      color: #f4f4f5;
    }

    .is-portal-dark .ts-lang-trigger:hover,
    .is-portal-dark .ts-lang-trigger.is-open {
      background: rgba(255, 255, 255, 0.14);
      border-color: #60a5fa;
      color: #ffffff;
    }

    .ts-lang-caret {
      transition: transform 150ms ease;
      opacity: 0.75;
    }

    .ts-lang-caret.is-rotated {
      transform: rotate(180deg);
    }

    .ts-lang-popover {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      width: 310px;
      max-width: min(310px, calc(100vw - 24px));
      padding: 10px;
      border-radius: 14px;
      border: 1px solid var(--border, rgba(113, 113, 122, 0.24));
      background: var(--bg-elevated, #ffffff);
      color: var(--text, #18181b);
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.16);
      z-index: 1200;
    }

    :host-context([data-theme="dark"]) .ts-lang-popover,
    .is-portal-dark .ts-lang-popover {
      background: var(--bg-elevated, #18181b);
      color: var(--text, #f4f4f5);
      border-color: var(--border, rgba(255, 255, 255, 0.14));
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.48);
    }

    .ts-lang-popover-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 2px 6px 8px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted, #71717a);
    }

    .ts-lang-loading {
      font-weight: 500;
      text-transform: none;
      letter-spacing: 0;
    }

    .ts-lang-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
      max-height: 280px;
      overflow-y: auto;
    }

    .ts-lang-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
      padding: 7px 9px;
      border-radius: 9px;
      border: 1px solid transparent;
      background: transparent;
      color: inherit;
      font-family: inherit;
      text-align: start;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease;
    }

    .ts-lang-option:hover {
      background: var(--bg-hover, rgba(37, 99, 235, 0.08));
    }

    .ts-lang-option.is-active {
      background: var(--accent-soft, rgba(37, 99, 235, 0.12));
      border-color: var(--accent-border, rgba(37, 99, 235, 0.35));
      color: var(--accent, #2563EB);
    }

    .ts-lang-option:focus-visible {
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: -1px;
    }

    .ts-lang-option-names {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .ts-lang-native {
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-lang-en {
      font-size: 10.5px;
      color: var(--text-muted, #71717a);
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-lang-check {
      flex-shrink: 0;
    }

    @media (max-width: 480px) {
      .ts-lang-trigger {
        height: 32px;
        padding: 0 8px;
      }

      .ts-lang-grid {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class TsLanguageSwitcherComponent {
  readonly languageService = inject(LanguageService);
  private readonly hostRef = inject(ElementRef<HTMLElement>, { optional: true });

  readonly tone = input<'auto' | 'portal'>('auto');
  readonly isOpen = signal(false);

  readonly triggerBtn = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');
  readonly optionBtns = viewChildren<ElementRef<HTMLButtonElement>>('optionBtn');

  readonly shortCode = computed(() => this.languageService.locale().toUpperCase());

  readonly triggerAriaLabel = computed(() => {
    const label = this.languageService.translate('shell.drawer.languages');
    const active = this.languageService.activeLanguage().nativeName;
    return `${label}: ${active}`;
  });

  toggleMenu(event?: Event): void {
    event?.stopPropagation();
    this.isOpen.update((v) => !v);
  }

  openAndFocus(index: number, event?: Event): void {
    event?.preventDefault();
    this.isOpen.set(true);
    setTimeout(() => {
      const items = this.optionBtns();
      items?.[index]?.nativeElement?.focus();
    }, 0);
  }

  async selectLanguage(code: SupportedLocale): Promise<void> {
    this.isOpen.set(false);
    await this.languageService.setLanguage(code);
    this.triggerBtn()?.nativeElement?.focus();
  }

  onListKeydown(event: KeyboardEvent): void {
    const items = this.optionBtns();
    if (!items || items.length === 0) return;

    const currentIdx = items.findIndex((ref) => ref.nativeElement === document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      this.isOpen.set(false);
      this.triggerBtn()?.nativeElement?.focus();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (currentIdx + 1) % items.length;
      items[next]?.nativeElement?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = (currentIdx - 1 + items.length) % items.length;
      items[prev]?.nativeElement?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.nativeElement?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.nativeElement?.focus();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    const hostEl = this.hostRef?.nativeElement;
    if (hostEl && event.target instanceof Node && !hostEl.contains(event.target)) {
      this.isOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onDocumentEscape(): void {
    if (this.isOpen()) {
      this.isOpen.set(false);
      this.triggerBtn()?.nativeElement?.focus();
    }
  }
}
