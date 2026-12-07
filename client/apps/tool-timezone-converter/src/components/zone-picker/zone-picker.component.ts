// apps/tool-timezone-converter/src/components/zone-picker/zone-picker.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HlmButtonImports,
  HlmInputImports,
  HlmTooltipImports,
  TsIconComponent,
} from '@acklet/tool-shell';
import { TimeFormatMode, ZoneCatalogEntry } from '../../models/timezone.models';
import {
  formatOffsetLabel,
  formatTimeDisplay,
  formatZoneCity,
  formatZoneRegion,
  getZoneOffsetMinutes,
  searchZones,
} from '../../services/timezone-engine';

interface ZoneOptionView {
  entry: ZoneCatalogEntry;
  offsetLabel: string;
  liveTime: string;
  isExcluded: boolean;
}

@Component({
  selector: 'app-zone-picker',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmButtonImports,
    HlmInputImports,
    HlmTooltipImports,
    TsIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="zp-root">
      @if (mode() === 'select') {
        <button
          #triggerBtn
          type="button"
          class="zp-trigger"
          [class.is-open]="isOpen()"
          [attr.aria-expanded]="isOpen()"
          [attr.aria-haspopup]="'listbox'"
          [attr.aria-label]="ariaLabel()"
          [hlmTooltip]="tooltip()"
          (click)="toggle()"
        >
          <span class="zp-trigger-leading">
            <ts-icon name="globe" [size]="16" class="zp-trigger-icon" />
            <span class="zp-trigger-text">
              <span class="zp-trigger-city">{{ selectedDisplay().city }}</span>
              <span class="zp-trigger-id">{{ selectedDisplay().id }}</span>
            </span>
          </span>
          <span class="zp-trigger-trailing">
            <span class="zp-offset-pill">{{ selectedDisplay().offsetLabel }}</span>
            <ts-icon
              name="chevron-down"
              [size]="14"
              class="zp-chevron"
              [class.is-rotated]="isOpen()"
            />
          </span>
        </button>
      } @else {
        <button
          #triggerBtn
          type="button"
          hlmBtn
          variant="outline"
          size="sm"
          class="zp-add-btn"
          [attr.aria-expanded]="isOpen()"
          [attr.aria-haspopup]="'listbox'"
          [attr.aria-label]="ariaLabel()"
          [hlmTooltip]="tooltip()"
          (click)="toggle()"
        >
          <ts-icon name="plus" [size]="15" />
          <span>{{ buttonLabel() }}</span>
        </button>
      }

      @if (isOpen()) {
        <div
          class="zp-popover"
          [class.align-right]="align() === 'right'"
          role="dialog"
          [attr.aria-label]="ariaLabel()"
        >
          <div class="zp-search-row">
            <ts-icon name="search" [size]="15" class="zp-search-icon" />
            <input
              #searchInput
              type="text"
              hlmInput
              class="zp-search-input"
              [ngModel]="query()"
              (ngModelChange)="onQueryChange($event)"
              (keydown)="onSearchKeydown($event)"
              placeholder="City, zone, or code (e.g. Tokyo, IST)..."
              aria-label="Search time zones"
              autocomplete="off"
              spellcheck="false"
            />
            @if (query()) {
              <button
                type="button"
                class="zp-clear-btn"
                aria-label="Clear search"
                (click)="clearSearch()"
              >
                <ts-icon name="x" [size]="14" />
              </button>
            }
          </div>

          <div class="zp-list" role="listbox" [attr.aria-label]="ariaLabel()">
            @if (filteredOptions().length === 0) {
              <div class="zp-empty">
                <p class="zp-empty-text">No matching time zones</p>
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="sm"
                  (click)="clearSearch()"
                >
                  Reset search
                </button>
              </div>
            } @else {
              @for (opt of filteredOptions(); track opt.entry.id; let idx = $index) {
                <button
                  type="button"
                  role="option"
                  class="zp-option"
                  [class.is-highlighted]="highlightedIndex() === idx"
                  [class.is-selected]="selectedZoneId() === opt.entry.id"
                  [class.is-excluded]="opt.isExcluded"
                  [disabled]="opt.isExcluded"
                  [attr.aria-selected]="selectedZoneId() === opt.entry.id"
                  (mouseenter)="highlightedIndex.set(idx)"
                  (click)="selectZone(opt.entry.id)"
                >
                  <span class="zp-opt-main">
                    <span class="zp-opt-city">{{ opt.entry.city }}</span>
                    <span class="zp-opt-sub">
                      {{ opt.entry.id }}
                      @if (opt.entry.aliases.length > 0) {
                        · {{ opt.entry.aliases.slice(0, 2).join(', ') }}
                      }
                    </span>
                  </span>
                  <span class="zp-opt-meta">
                    <span class="zp-opt-time">{{ opt.liveTime }}</span>
                    <span class="zp-opt-offset">{{ opt.offsetLabel }}</span>
                  </span>
                </button>
              }
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      position: relative;
      min-width: 0;
    }

    .zp-root {
      position: relative;
      width: 100%;
    }

    .zp-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      min-height: 46px;
      padding: 8px 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset, #202530);
      border: 1px solid var(--border, #303744);
      color: var(--text, #F3F4F6);
      font-family: var(--ts-font-sans);
      text-align: left;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .zp-trigger:hover {
      border-color: var(--ts-border-hover, #3F4756);
      background: var(--surface-hover);
    }

    .zp-trigger.is-open {
      border-color: var(--accent);
    }

    .zp-trigger:focus-visible,
    .zp-add-btn:focus-visible,
    .zp-clear-btn:focus-visible,
    .zp-option:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .zp-trigger-leading {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .zp-trigger-icon {
      color: var(--accent-strong, var(--accent));
      flex-shrink: 0;
    }

    .zp-trigger-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .zp-trigger-city {
      font-size: 14px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .zp-trigger-id {
      font-size: 12px;
      line-height: 1.25;
      color: var(--text-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .zp-trigger-trailing {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .zp-offset-pill {
      font-size: 11.5px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 9999px;
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
      border: 1px solid var(--accent-border);
      white-space: nowrap;
    }

    .zp-chevron {
      color: var(--text-3);
      transition: transform 150ms ease;
    }

    .zp-chevron.is-rotated {
      transform: rotate(180deg);
    }

    .zp-add-btn {
      gap: 6px;
      min-height: 36px;
      border-radius: var(--ts-radius-control, 12px);
    }

    .zp-popover {
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      z-index: 60;
      width: min(100%, 380px);
      min-width: min(290px, 90vw);
      background: var(--ts-surface-raised, #1C2029);
      border: 1px solid var(--border, #303744);
      border-radius: var(--ts-radius-inner, 16px);
      box-shadow: var(--ts-shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.45));
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .zp-popover.align-right {
      left: auto;
      right: 0;
    }

    .zp-search-row {
      position: relative;
      display: flex;
      align-items: center;
    }

    .zp-search-icon {
      position: absolute;
      left: 10px;
      color: var(--text-3);
      pointer-events: none;
    }

    .zp-search-input {
      width: 100%;
      height: 38px;
      padding: 0 32px 0 32px;
      font-size: 13.5px;
      border-radius: 10px;
      background: var(--ts-surface-inset);
      border: 1px solid var(--border);
      color: var(--text);
    }

    .zp-search-input:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 0;
    }

    .zp-clear-btn {
      position: absolute;
      right: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: var(--text-3);
      cursor: pointer;
    }

    .zp-clear-btn:hover {
      background: var(--surface-hover);
      color: var(--text);
    }

    .zp-list {
      max-height: 280px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
      scrollbar-width: thin;
      scrollbar-color: var(--ts-scrollbar-thumb) transparent;
    }

    .zp-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      padding: 8px 10px;
      border: none;
      border-radius: 10px;
      background: transparent;
      color: var(--text);
      text-align: left;
      cursor: pointer;
      font-family: var(--ts-font-sans);
      transition: background-color 120ms ease;
    }

    .zp-option:hover:not(:disabled),
    .zp-option.is-highlighted:not(:disabled) {
      background: var(--surface-hover);
    }

    .zp-option.is-selected {
      background: var(--accent-soft);
    }

    .zp-option.is-excluded {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .zp-opt-main {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1 1 auto;
    }

    .zp-opt-city {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .zp-opt-sub {
      font-size: 11.5px;
      color: var(--text-3);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .zp-opt-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      flex-shrink: 0;
    }

    .zp-opt-time {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .zp-opt-offset {
      font-size: 11px;
      color: var(--text-2);
      font-variant-numeric: tabular-nums;
    }

    .zp-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 20px 12px;
      text-align: center;
    }

    .zp-empty-text {
      font-size: 13px;
      color: var(--text-2);
      margin: 0;
    }

    @media (max-width: 639px) {
      .zp-popover {
        width: 100%;
        min-width: 0;
      }
      .zp-popover.align-right {
        left: 0;
        right: 0;
      }
    }
  `],
})
export class ZonePickerComponent {
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  readonly selectedZoneId = input<string>('UTC');
  readonly mode = input<'select' | 'add'>('select');
  readonly buttonLabel = input<string>('Add zone');
  readonly ariaLabel = input<string>('Select time zone');
  readonly tooltip = input<string>('Search and select an IANA time zone');
  readonly align = input<'left' | 'right'>('left');
  readonly excludedZoneIds = input<string[]>([]);
  readonly format = input<TimeFormatMode>('12h');
  readonly nowMs = input<number>(Date.now());

  readonly zoneSelected = output<string>();

  readonly searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  readonly triggerBtnRef = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');

  readonly isOpen = signal(false);
  readonly query = signal('');
  readonly highlightedIndex = signal(0);

  readonly selectedDisplay = computed(() => {
    const id = this.selectedZoneId() || 'UTC';
    const now = this.nowMs();
    return {
      id,
      city: formatZoneCity(id),
      region: formatZoneRegion(id),
      offsetLabel: formatOffsetLabel(getZoneOffsetMinutes(now, id)),
    };
  });

  readonly filteredOptions = computed<ZoneOptionView[]>(() => {
    const entries = searchZones(this.query(), 45);
    const excluded = new Set(this.excludedZoneIds());
    const now = this.nowMs();
    const fmt = this.format();

    return entries.map((entry) => ({
      entry,
      offsetLabel: formatOffsetLabel(getZoneOffsetMinutes(now, entry.id)),
      liveTime: formatTimeDisplay(now, entry.id, fmt),
      isExcluded: this.mode() === 'add' && excluded.has(entry.id),
    }));
  });

  toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  open(): void {
    this.isOpen.set(true);
    this.query.set('');
    this.highlightedIndex.set(0);
    setTimeout(() => {
      this.searchInputRef()?.nativeElement?.focus();
    }, 0);
  }

  close(restoreFocus = false): void {
    this.isOpen.set(false);
    if (restoreFocus) {
      this.triggerBtnRef()?.nativeElement?.focus();
    }
  }

  onQueryChange(val: string): void {
    this.query.set(val);
    this.highlightedIndex.set(0);
  }

  clearSearch(): void {
    this.query.set('');
    this.highlightedIndex.set(0);
    this.searchInputRef()?.nativeElement?.focus();
  }

  selectZone(zoneId: string): void {
    this.zoneSelected.emit(zoneId);
    this.close(true);
  }

  onSearchKeydown(event: KeyboardEvent): void {
    const options = this.filteredOptions();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
      return;
    }
    if (!options.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = (this.highlightedIndex() + 1) % options.length;
      this.highlightedIndex.set(next);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev = (this.highlightedIndex() - 1 + options.length) % options.length;
      this.highlightedIndex.set(prev);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = options[this.highlightedIndex()];
      if (chosen && !chosen.isExcluded) {
        this.selectZone(chosen.entry.id);
      }
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.close(false);
    }
  }
}
