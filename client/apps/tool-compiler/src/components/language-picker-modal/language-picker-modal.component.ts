// apps/tool-compiler/src/components/language-picker-modal/language-picker-modal.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolI18nService, TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import {
  LanguageId,
  LanguagePickerCategoryGroup,
  LanguagePickerItem,
  filterLanguagePickerGroups
} from '../../config/language-registry';
import { LangIconComponent } from '../lang-icon/lang-icon.component';
import { trCompiler } from '../../config/compiler-i18n.util';

const DEFAULT_VISIBLE_PER_CATEGORY = 6;

@Component({
  selector: 'tc-language-picker-modal',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsTooltipDirective, LangIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tc-lp-backdrop" [class.is-closing]="closing()" (click)="close.emit()">
      <div
        #dialog
        class="tc-lp-dialog"
        [class.is-closing]="closing()"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tc-lang-picker-title"
        (click)="$event.stopPropagation()"
      >
        <header class="tc-lp-head">
          <h2 id="tc-lang-picker-title" class="tc-lp-title">{{ tr('pickerTitle', 'Choose a Language to Get Started') }}</h2>
          <button
            type="button"
            class="tc-lp-close"
            (click)="close.emit()"
            [attr.aria-label]="tr('pickerClose', 'Close language picker')"
            [tsTooltip]="tr('close', 'Close') + ' (Esc)'"
            tooltipPosition="left"
          >
            <ts-icon name="x" [size]="16" />
          </button>
        </header>

        <div class="tc-lp-search-wrap">
          <ts-icon name="search" [size]="15" />
          <input
            #searchInput
            type="search"
            class="tc-lp-search borderless-input no-focus-ring"
            [placeholder]="tr('pickerSearchPlaceholder', 'Search languages (e.g. py, js, c++, java, sql)...')"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
            [attr.aria-label]="tr('pickerSearchPlaceholder', 'Search languages')"
          />
          @if (query()) {
            <button
              type="button"
              class="tc-lp-clear"
              (click)="query.set(''); searchInput.focus()"
              [attr.aria-label]="tr('clearSearch', 'Clear search')"
            >
              <ts-icon name="x" [size]="13" />
            </button>
          }
        </div>

        <div class="tc-lp-body">
          @if (filteredGroups().length === 0) {
            <div class="tc-lp-empty">
              <ts-icon name="search-x" [size]="24" />
              <p>{{ tr('pickerNoMatch', 'No languages match "{{query}}".', { query: query().trim() }) }}</p>
            </div>
          } @else {
            @for (group of filteredGroups(); track group.id) {
              <section class="tc-lp-group" [attr.aria-label]="categoryLabel(group)">
                <h3 class="tc-lp-group-title">{{ categoryLabel(group) }}</h3>
                <div class="tc-lp-grid">
                  @for (item of group.items; track item.key) {
                    <button
                      type="button"
                      class="tc-lp-tile"
                      [class.is-selected]="item.status === 'active' && item.languageId === activeLanguageId()"
                      [class.is-soon]="item.status !== 'active'"
                      [disabled]="item.status !== 'active'"
                      [attr.aria-label]="tileAriaLabel(item)"
                      [attr.aria-pressed]="item.status === 'active' && item.languageId === activeLanguageId()"
                      [tsTooltip]="item.status !== 'active' ? item.name + ' — ' + tr('comingSoon', 'Coming soon') : item.name"
                      tooltipPosition="top"
                      (click)="onSelect(item)"
                    >
                      <span class="tc-lp-tile-icon">
                        <tc-lang-icon [lang]="item.languageId" [size]="22" />
                      </span>
                      <span class="tc-lp-tile-meta">
                        <span class="tc-lp-tile-name" dir="ltr">{{ item.name }}</span>
                        @if (item.status !== 'active') {
                          <span class="tc-lp-soon-tag">{{ tr('comingSoon', 'Coming soon') }}</span>
                        } @else if (item.subtitle) {
                          <span class="tc-lp-tile-sub" dir="ltr">{{ item.subtitle }}</span>
                        }
                      </span>
                    </button>
                  }
                </div>
              </section>
            }
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .tc-lp-backdrop {
      position: fixed;
      inset: 0;
      z-index: 90;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(4px);
      animation: tcLpFadeIn 190ms cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
    }

    .tc-lp-backdrop.is-closing {
      pointer-events: none;
      animation: tcLpFadeOut 170ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    .tc-lp-dialog {
      width: min(760px, 100%);
      max-height: min(82vh, 720px);
      display: flex;
      flex-direction: column;
      border-radius: 16px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-panel);
      color: var(--tc-text);
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.4);
      overflow: hidden;
      animation: tcLpDialogIn 210ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .tc-lp-dialog.is-closing {
      animation: tcLpDialogOut 170ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    @keyframes tcLpFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tcLpFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes tcLpDialogIn {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tcLpDialogOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(8px) scale(0.96);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .tc-lp-backdrop,
      .tc-lp-backdrop.is-closing,
      .tc-lp-dialog,
      .tc-lp-dialog.is-closing {
        animation-duration: 60ms;
      }
    }

    .tc-lp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
    }

    .tc-lp-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--tc-text);
    }

    .tc-lp-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
    }

    .tc-lp-close:hover {
      background: var(--tc-bg-hover);
      color: var(--tc-text);
    }

    .tc-lp-search-wrap {
      flex: 0 0 42px;
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 14px 20px 6px;
      padding: 0 14px;
      height: 42px;
      min-height: 42px;
      border-radius: 10px;
      border: 1px solid var(--tc-border-strong);
      background: var(--tc-bg-chrome);
      color: var(--tc-text-muted);
      box-sizing: border-box;
    }

    .tc-lp-search-wrap:focus-within {
      border-color: var(--tc-accent);
      box-shadow: 0 0 0 2px var(--tc-accent-soft);
    }

    .tc-lp-search {
      flex: 1 1 auto;
      height: 100%;
      margin: 0;
      padding: 0;
      border: none;
      background: transparent;
      color: var(--tc-text);
      font-family: inherit;
      font-size: 13.5px;
      line-height: 1.4;
      outline: none;
      box-shadow: none;
    }

    .tc-lp-search:focus,
    .tc-lp-search:focus-visible {
      border: none;
      outline: none;
      box-shadow: none;
    }

    .tc-lp-clear {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border: none;
      border-radius: 5px;
      background: transparent;
      color: var(--tc-text-muted);
      cursor: pointer;
    }

    .tc-lp-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 12px 20px 20px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      scrollbar-width: none;
    }

    .tc-lp-body::-webkit-scrollbar {
      display: none;
    }

    .tc-lp-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .tc-lp-group-title {
      margin: 0;
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--tc-text-muted);
    }

    .tc-lp-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 9px;
    }

    @media (max-width: 640px) {
      .tc-lp-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .tc-lp-tile {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--tc-border);
      background: var(--tc-bg-chrome);
      color: var(--tc-text);
      text-align: left;
      font-family: inherit;
      cursor: pointer;
      transition: border-color 120ms ease, background 120ms ease, transform 120ms ease;
    }

    .tc-lp-tile:hover:not(:disabled) {
      border-color: var(--tc-accent);
      background: var(--tc-accent-soft);
      transform: translateY(-1px);
    }

    .tc-lp-tile.is-selected {
      border-color: var(--tc-accent);
      background: var(--tc-accent-soft);
      box-shadow: inset 0 0 0 1px var(--tc-accent);
    }

    .tc-lp-tile.is-soon,
    .tc-lp-tile:disabled {
      opacity: 0.56;
      cursor: not-allowed;
    }

    .tc-lp-tile:focus-visible,
    .tc-lp-close:focus-visible,
    .tc-lp-more-btn:focus-visible {
      outline: 2px solid var(--tc-accent);
      outline-offset: 2px;
    }

    .tc-lp-tile-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      flex-shrink: 0;
    }

    .tc-lp-tile-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .tc-lp-tile-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--tc-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tc-lp-tile-sub {
      font-size: 11px;
      color: var(--tc-text-muted);
    }

    .tc-lp-soon-tag {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--tc-text-muted);
    }

    .tc-lp-more-btn {
      align-self: flex-start;
      height: 28px;
      padding: 0 12px;
      border-radius: 7px;
      border: 1px solid var(--tc-border-strong);
      background: transparent;
      color: var(--tc-accent);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .tc-lp-more-btn:hover {
      background: var(--tc-accent-soft);
    }

    .tc-lp-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 36px 16px;
      color: var(--tc-text-muted);
      font-size: 13.5px;
    }

    .tc-lp-empty p {
      margin: 0;
    }
  `]
})
export class LanguagePickerModalComponent implements AfterViewInit {
  private readonly i18n = inject(ToolI18nService, { optional: true });

  tr(key: string, fallback: string, params?: Record<string, string | number>): string {
    return trCompiler(this.i18n, key, fallback, params);
  }

  categoryLabel(group: LanguagePickerCategoryGroup): string {
    switch (group.id) {
      case 'programming': return this.tr('catProgramming', group.label);
      case 'web': return this.tr('catWeb', group.label);
      case 'backend': return this.tr('catBackend', group.label);
      case 'databases': return this.tr('catDatabases', group.label);
      default: return group.label;
    }
  }
  private readonly dialogRef = viewChild<ElementRef<HTMLDivElement>>('dialog');
  private readonly searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  readonly activeLanguageId = input<LanguageId>('python');
  readonly closing = input<boolean>(false);
  readonly selectLanguage = output<LanguageId>();
  readonly close = output<void>();

  readonly query = signal<string>('');
  readonly expandedCategories = signal<Set<string>>(new Set());

  readonly filteredGroups = computed<ReadonlyArray<LanguagePickerCategoryGroup>>(() =>
    filterLanguagePickerGroups(this.query())
  );

  ngAfterViewInit(): void {
    setTimeout(() => this.searchInputRef()?.nativeElement.focus(), 0);
  }

  visibleItems(group: LanguagePickerCategoryGroup): ReadonlyArray<LanguagePickerItem> {
    if (this.query().trim() || this.isExpanded(group.id)) {
      return group.items;
    }
    return group.items.slice(0, DEFAULT_VISIBLE_PER_CATEGORY);
  }

  hasMore(group: LanguagePickerCategoryGroup): boolean {
    return !this.query().trim() && group.items.length > DEFAULT_VISIBLE_PER_CATEGORY;
  }

  hiddenCount(group: LanguagePickerCategoryGroup): number {
    return Math.max(0, group.items.length - DEFAULT_VISIBLE_PER_CATEGORY);
  }

  isExpanded(categoryId: string): boolean {
    return this.expandedCategories().has(categoryId);
  }

  toggleExpand(categoryId: string): void {
    this.expandedCategories.update((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  tileAriaLabel(item: LanguagePickerItem): string {
    return item.status === 'active'
      ? `${item.name}, active`
      : `${item.name}, coming soon`;
  }

  onSelect(item: LanguagePickerItem): void {
    if (item.status !== 'active') return;
    this.selectLanguage.emit(item.languageId);
  }

  @HostListener('document:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close.emit();
      return;
    }
    if (event.key === 'Tab') {
      this.trapFocus(event);
    }
  }

  private trapFocus(event: KeyboardEvent): void {
    const dialog = this.dialogRef()?.nativeElement;
    if (!dialog) return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (event.shiftKey) {
      if (!active || active === first || !dialog.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !dialog.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }
}
