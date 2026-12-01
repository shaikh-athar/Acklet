// client/apps/tool-docs/src/app/components/tdb-select/tdb-select.component.ts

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
import { TdbLucideIconComponent } from '../tdb-lucide-icon/tdb-lucide-icon.component';

export interface TdbSelectOption {
  value: string;
  label: string;
}

@Component({
  selector: 'tdb-select',
  standalone: true,
  imports: [TdbLucideIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tdb-dropdown" [class.tdb-dropdown--open]="menuOpen()" [class.tdb-dropdown--compact]="compact">
      <button
        type="button"
        class="tdb-dropdown__trigger"
        (click)="toggleMenu($event)"
        aria-haspopup="listbox"
        [attr.aria-expanded]="menuOpen()"
        [attr.aria-label]="ariaLabel || placeholder"
      >
        <span class="tdb-dropdown__value">{{ selectedLabel() }}</span>
        <tdb-icon
          name="chevron-down"
          [size]="14"
          class="tdb-dropdown__chevron"
          [class.tdb-dropdown__chevron--open]="menuOpen()"
        />
      </button>

      @if (menuOpen()) {
        <div class="tdb-dropdown__menu" role="listbox" [attr.aria-label]="ariaLabel || placeholder">
          @for (opt of options; track opt.value) {
            <button
              type="button"
              role="option"
              class="tdb-dropdown__option"
              [class.tdb-dropdown__option--selected]="opt.value === value"
              [attr.aria-selected]="opt.value === value"
              (click)="selectOption(opt.value, $event)"
            >
              <span>{{ opt.label }}</span>
              @if (opt.value === value) {
                <tdb-icon name="check" [size]="13" />
              }
            </button>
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
      .tdb-dropdown {
        position: relative;
        width: 100%;
      }
      .tdb-dropdown__trigger {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--docs-space-2, 8px);
        padding: 9px 12px;
        background-color: var(--docs-color-bg);
        color: var(--docs-color-text);
        border: 1px solid var(--docs-color-border);
        border-radius: var(--docs-radius-md, 10px);
        font-family: inherit;
        font-size: var(--docs-text-sm, 0.875rem);
        line-height: 1.45;
        cursor: pointer;
        box-shadow: var(--docs-shadow-xs, 0 1px 2px rgba(0, 0, 0, 0.05));
        transition: border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease;
      }
      .tdb-dropdown--compact .tdb-dropdown__trigger {
        padding: 7px 12px;
        font-size: var(--docs-text-xs, 0.8125rem);
        border-radius: var(--docs-radius-md, 10px);
      }
      .tdb-dropdown__trigger:hover {
        border-color: var(--docs-color-border-strong);
      }
      .tdb-dropdown__trigger:focus-visible,
      .tdb-dropdown--open .tdb-dropdown__trigger {
        outline: none;
        border-color: var(--docs-color-text);
      }
      .tdb-dropdown__value {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        text-align: left;
      }
      .tdb-dropdown__chevron {
        color: var(--docs-color-text-muted);
        transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .tdb-dropdown__chevron--open {
        transform: rotate(180deg);
      }
      .tdb-dropdown__menu {
        position: absolute;
        top: calc(100% + 5px);
        left: 0;
        right: 0;
        min-width: 170px;
        z-index: var(--docs-z-popover, 70);
        max-height: 240px;
        overflow-y: auto;
        padding: 5px;
        background-color: var(--docs-color-card);
        border: 1px solid var(--docs-color-border);
        border-radius: var(--docs-radius-lg, 12px);
        box-shadow: var(--docs-shadow-lg, 0 12px 28px rgba(0, 0, 0, 0.16));
        transform-origin: top center;
        animation: tdbDropdownEnter 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .tdb-dropdown__option {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        border: none;
        background: transparent;
        color: var(--docs-color-text);
        font-family: inherit;
        font-size: var(--docs-text-sm, 0.875rem);
        border-radius: var(--docs-radius-sm, 6px);
        text-align: left;
        cursor: pointer;
        transition: background-color 140ms ease, color 140ms ease;
      }
      .tdb-dropdown__option:hover {
        background-color: var(--docs-color-bg-subtle);
      }
      .tdb-dropdown__option--selected {
        background-color: var(--docs-color-bg-muted);
        font-weight: var(--docs-font-semibold, 600);
      }
      @keyframes tdbDropdownEnter {
        from {
          opacity: 0;
          transform: translateY(-4px) scale(0.98);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .tdb-dropdown__trigger,
        .tdb-dropdown__chevron,
        .tdb-dropdown__menu,
        .tdb-dropdown__option {
          transition: none;
          animation: none;
        }
      }
    `
  ]
})
export class TdbSelectComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>, { optional: true });

  @Input() options: TdbSelectOption[] = [];
  @Input() value = '';
  @Input() placeholder = 'Select option';
  @Input() ariaLabel = '';
  @Input() compact = false;

  @Output() valueChange = new EventEmitter<string>();

  readonly menuOpen = signal<boolean>(false);

  selectedLabel(): string {
    const match = this.options.find(opt => opt.value === this.value);
    return match?.label || this.options[0]?.label || this.placeholder;
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.menuOpen.update(v => !v);
  }

  selectOption(val: string, event: Event): void {
    event.stopPropagation();
    this.value = val;
    this.menuOpen.set(false);
    this.valueChange.emit(val);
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

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
    }
  }
}
