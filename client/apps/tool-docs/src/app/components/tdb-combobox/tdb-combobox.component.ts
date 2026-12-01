// client/apps/tool-docs/src/app/components/tdb-combobox/tdb-combobox.component.ts

import {
  Component,
  Input,
  Output,
  EventEmitter,
  ElementRef,
  HostListener,
  inject,
  signal,
  ChangeDetectionStrategy
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TdbLucideIconComponent } from '../tdb-lucide-icon/tdb-lucide-icon.component';

export interface TdbComboboxOption {
  value: string;
  label: string;
  keywords?: string;
}

@Component({
  selector: 'tdb-combobox',
  standalone: true,
  imports: [FormsModule, TdbLucideIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tdb-combobox" [class.tdb-combobox--open]="menuOpen()" [class.tdb-combobox--compact]="compact">
      <div class="tdb-combobox__control">
        <input
          type="text"
          class="tdb-combobox__input"
          [class.tdb-mono]="mono"
          [ngModel]="value"
          (ngModelChange)="onInputChange($event)"
          (focus)="openMenu()"
          (keydown)="onInputKeyDown($event)"
          [placeholder]="placeholder"
          [attr.aria-label]="ariaLabel || placeholder"
          role="combobox"
          aria-autocomplete="list"
          [attr.aria-expanded]="menuOpen()"
        />
        @if (value && value.trim()) {
          <button
            type="button"
            class="tdb-combobox__clear"
            (mousedown)="$event.preventDefault()"
            (click)="clearValue($event)"
            aria-label="Clear value"
          >
            <tdb-icon name="x" [size]="12" />
          </button>
        }
        <button
          type="button"
          class="tdb-combobox__toggle"
          (mousedown)="$event.preventDefault()"
          (click)="toggleMenu($event)"
          [attr.aria-label]="'Toggle ' + (ariaLabel || 'options')"
          tabindex="-1"
        >
          <tdb-icon
            name="chevron-down"
            [size]="14"
            class="tdb-combobox__chevron"
            [class.tdb-combobox__chevron--open]="menuOpen()"
          />
        </button>
      </div>

      @if (menuOpen()) {
        <div class="tdb-combobox__menu" role="listbox" [attr.aria-label]="ariaLabel || placeholder">
          @for (opt of filteredOptions(); track opt.value; let oi = $index) {
            <button
              type="button"
              role="option"
              class="tdb-combobox__option"
              [class.tdb-combobox__option--selected]="isOptionSelected(opt)"
              [class.tdb-combobox__option--active]="highlightedIndex() === oi"
              [attr.aria-selected]="isOptionSelected(opt)"
              (mousedown)="$event.preventDefault()"
              (mouseenter)="highlightedIndex.set(oi)"
              (click)="selectOption(opt.value, $event)"
            >
              <span class="tdb-combobox__option-main">
                <span class="tdb-combobox__option-label">{{ opt.label }}</span>
                <span class="tdb-combobox__option-code">{{ opt.value }}</span>
              </span>
              @if (isOptionSelected(opt)) {
                <tdb-icon name="check" [size]="13" />
              }
            </button>
          }

          @if (allowCustom && customDraftValue(); as customVal) {
            <button
              type="button"
              role="option"
              class="tdb-combobox__option tdb-combobox__option--custom"
              [class.tdb-combobox__option--active]="highlightedIndex() === filteredOptions().length"
              (mousedown)="$event.preventDefault()"
              (mouseenter)="highlightedIndex.set(filteredOptions().length)"
              (click)="selectOption(customVal, $event)"
            >
              <span class="tdb-combobox__option-custom">
                <tdb-icon name="plus" [size]="12" />
                <span>Use custom "<strong>{{ customVal }}</strong>"</span>
              </span>
            </button>
          } @else if (filteredOptions().length === 0) {
            <div class="tdb-combobox__empty">No matching options</div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }
      .tdb-combobox {
        position: relative;
        width: 100%;
      }
      .tdb-combobox__control {
        position: relative;
        display: flex;
        align-items: center;
        width: 100%;
        background-color: var(--docs-color-bg);
        border: 1px solid var(--docs-color-border);
        border-radius: var(--docs-radius-md, 10px);
        transition: border-color 160ms ease, box-shadow 160ms ease;
      }
      .tdb-combobox__control:hover {
        border-color: var(--docs-color-border-strong);
      }
      .tdb-combobox--open .tdb-combobox__control,
      .tdb-combobox__control:focus-within {
        border-color: var(--docs-color-text);
      }
      .tdb-combobox__input {
        flex: 1;
        min-width: 0;
        width: 100%;
        padding: 9px 12px;
        border: none;
        background: transparent;
        color: var(--docs-color-text);
        font-family: inherit;
        font-size: var(--docs-text-sm, 0.875rem);
        line-height: 1.45;
        outline: none;
      }
      .tdb-combobox--compact .tdb-combobox__input {
        padding: 7px 10px;
        font-size: var(--docs-text-xs, 0.8125rem);
      }
      .tdb-combobox__input::placeholder {
        color: var(--docs-color-text-subtle);
      }
      .tdb-combobox__clear,
      .tdb-combobox__toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        background: transparent;
        color: var(--docs-color-text-muted);
        cursor: pointer;
        border-radius: 6px;
        flex-shrink: 0;
        transition: color 140ms ease, background-color 140ms ease;
      }
      .tdb-combobox__clear {
        width: 22px;
        height: 22px;
      }
      .tdb-combobox__toggle {
        width: 28px;
        height: 28px;
        margin-right: 4px;
      }
      .tdb-combobox__clear:hover,
      .tdb-combobox__toggle:hover {
        color: var(--docs-color-text);
        background-color: var(--docs-color-bg-muted);
      }
      .tdb-combobox__chevron {
        transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .tdb-combobox__chevron--open {
        transform: rotate(180deg);
      }
      .tdb-combobox__menu {
        position: absolute;
        top: calc(100% + 5px);
        left: 0;
        right: 0;
        z-index: var(--docs-z-popover, 70);
        max-height: 248px;
        overflow-y: auto;
        padding: 5px;
        background-color: var(--docs-color-card);
        border: 1px solid var(--docs-color-border);
        border-radius: var(--docs-radius-lg, 12px);
        box-shadow: var(--docs-shadow-lg, 0 12px 28px rgba(0, 0, 0, 0.16));
        transform-origin: top center;
        animation: tdbComboboxEnter 170ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .tdb-combobox__option {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 10px;
        border: none;
        background: transparent;
        color: var(--docs-color-text);
        font-family: inherit;
        font-size: var(--docs-text-sm, 0.84rem);
        border-radius: var(--docs-radius-sm, 6px);
        text-align: left;
        cursor: pointer;
        transition: background-color 120ms ease;
      }
      .tdb-combobox__option:hover,
      .tdb-combobox__option--active {
        background-color: var(--docs-color-bg-subtle);
      }
      .tdb-combobox__option--selected {
        background-color: var(--docs-color-bg-muted);
        font-weight: var(--docs-font-semibold, 600);
      }
      .tdb-combobox__option-main {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .tdb-combobox__option-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .tdb-combobox__option-code {
        font-family: var(--docs-font-mono);
        font-size: 11px;
        color: var(--docs-color-text-subtle);
        padding: 1px 6px;
        border-radius: 5px;
        background-color: var(--docs-color-bg-muted);
      }
      .tdb-combobox__option--custom {
        border-top: 1px dashed var(--docs-color-border-subtle);
        margin-top: 3px;
        padding-top: 9px;
      }
      .tdb-combobox__option-custom {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: var(--docs-text-xs, 0.8rem);
        color: var(--docs-color-text);
      }
      .tdb-combobox__empty {
        padding: 10px 12px;
        font-size: var(--docs-text-xs, 0.8rem);
        color: var(--docs-color-text-subtle);
      }
      @keyframes tdbComboboxEnter {
        from {
          opacity: 0;
          transform: translateY(-4px) scale(0.98);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
    `
  ]
})
export class TdbComboboxComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>, { optional: true });

  @Input() options: TdbComboboxOption[] = [];
  @Input() value = '';
  @Input() placeholder = 'Select or type...';
  @Input() ariaLabel = '';
  @Input() allowCustom = true;
  @Input() compact = false;
  @Input() mono = false;

  @Output() willMutate = new EventEmitter<void>();
  @Output() valueChange = new EventEmitter<string>();

  readonly menuOpen = signal<boolean>(false);
  readonly highlightedIndex = signal<number>(0);
  private readonly filterQuery = signal<string>('');
  private isFilteringFromTyping = false;

  filteredOptions(): TdbComboboxOption[] {
    const raw = (this.isFilteringFromTyping ? this.filterQuery() : '').trim().toLowerCase();
    if (!raw) return this.options;
    const prefix: TdbComboboxOption[] = [];
    const contains: TdbComboboxOption[] = [];
    for (const opt of this.options) {
      const val = opt.value.toLowerCase();
      const lbl = opt.label.toLowerCase();
      const kw = (opt.keywords || '').toLowerCase();
      if (val.startsWith(raw) || lbl.startsWith(raw)) {
        prefix.push(opt);
      } else if (val.includes(raw) || lbl.includes(raw) || kw.includes(raw)) {
        contains.push(opt);
      }
    }
    return [...prefix, ...contains];
  }

  customDraftValue(): string | null {
    const q = (this.isFilteringFromTyping ? this.filterQuery() : this.value || '').trim();
    if (!q) return null;
    const lower = q.toLowerCase();
    const exactMatch = this.options.some(
      o => o.value.toLowerCase() === lower || o.label.toLowerCase() === lower
    );
    return exactMatch ? null : q;
  }

  isOptionSelected(opt: TdbComboboxOption): boolean {
    return (this.value || '').trim().toLowerCase() === opt.value.toLowerCase();
  }

  openMenu(): void {
    this.isFilteringFromTyping = false;
    this.filterQuery.set(this.value || '');
    this.menuOpen.set(true);
    this.highlightedIndex.set(0);
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    } else {
      this.openMenu();
    }
  }

  onInputChange(nextVal: string): void {
    this.value = nextVal;
    this.isFilteringFromTyping = true;
    this.filterQuery.set(nextVal);
    this.menuOpen.set(true);
    this.highlightedIndex.set(0);
    this.valueChange.emit(nextVal);
  }

  selectOption(val: string, event?: Event): void {
    event?.stopPropagation();
    this.willMutate.emit();
    this.value = val;
    this.isFilteringFromTyping = false;
    this.filterQuery.set(val);
    this.menuOpen.set(false);
    this.valueChange.emit(val);
  }

  clearValue(event: Event): void {
    event.stopPropagation();
    this.willMutate.emit();
    this.value = '';
    this.isFilteringFromTyping = true;
    this.filterQuery.set('');
    this.valueChange.emit('');
    this.menuOpen.set(true);
    this.highlightedIndex.set(0);
  }

  onInputKeyDown(event: KeyboardEvent): void {
    const opts = this.filteredOptions();
    const hasCustom = this.allowCustom && Boolean(this.customDraftValue());
    const total = opts.length + (hasCustom ? 1 : 0);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.menuOpen()) {
        this.openMenu();
        return;
      }
      if (total > 0) {
        this.highlightedIndex.update(i => (i + 1) % total);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (total > 0 && this.menuOpen()) {
        this.highlightedIndex.update(i => (i - 1 + total) % total);
      }
    } else if (event.key === 'Enter' && this.menuOpen()) {
      const idx = this.highlightedIndex();
      if (idx >= 0 && idx < opts.length) {
        event.preventDefault();
        this.selectOption(opts[idx].value, event);
      } else if (hasCustom) {
        const custom = this.customDraftValue();
        if (custom) {
          event.preventDefault();
          this.selectOption(custom, event);
        }
      }
    } else if (event.key === 'Escape' && this.menuOpen()) {
      event.stopPropagation();
      this.menuOpen.set(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) return;
    const host = this.hostEl?.nativeElement;
    if (host && event.target instanceof Node && host.contains(event.target)) {
      return;
    }
    this.menuOpen.set(false);
  }
}
