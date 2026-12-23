// apps/tool-timezone-converter/src/components/dropdown/dropdown.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  HlmButtonImports,
  HlmInputImports,
  HlmTooltipImports,
  ToolI18nService,
  TsIconComponent,
} from '@acklet/tool-shell';
import { TimezoneBadgeComponent } from '../tz-badge/tz-badge.component';

import { TranslocoPipe } from '@jsverse/transloco';
export interface DropdownOption {
  value: string;
  label: string;
  secondaryText?: string;
  searchText?: string;
  disabled?: boolean;
}

let nextDropdownId = 0;

@Component({
  selector: 'app-dropdown',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmButtonImports,
    HlmInputImports,
    HlmTooltipImports,
    TsIconComponent,
    TimezoneBadgeComponent, TranslocoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dd-root">
      @if (variant() === 'action') {
        <button
          #triggerBtn
          type="button"
          hlmBtn variant="outline"
          size="sm"
          role="combobox"
          class="dd-action-trigger"
          [id]="triggerId"
          [class.is-open]="isOpen()"
          [attr.aria-expanded]="isOpen()"
          aria-haspopup="listbox"
          [attr.aria-controls]="listboxId"
          [attr.aria-activedescendant]="isOpen() ? activeOptionDomId() : null"
          [attr.aria-label]="ariaLabel() || buttonLabel()"
          [attr.aria-labelledby]="ariaLabelledBy() || null"
          [hlmTooltip]="tooltip()"
          (click)="toggle()"
          (keydown)="onTriggerKeydown($event)"
        >
          <ts-icon [name]="leadingIcon() || 'plus'" [size]="15" class="dd-icon" />
          <span>{{ buttonLabel() }}</span>
          <ts-icon
            name="chevron-down"
            [size]="14"
            class="dd-chevron"
            [class.is-rotated]="isOpen()"
          />
        </button>
      } @else {
        <button
          #triggerBtn
          type="button"
          role="combobox"
          class="dd-trigger"
          [id]="triggerId"
          [class.is-open]="isOpen()"
          [class.is-compact]="compact()"
          [attr.aria-expanded]="isOpen()"
          aria-haspopup="listbox"
          [attr.aria-controls]="listboxId"
          [attr.aria-activedescendant]="isOpen() ? activeOptionDomId() : null"
          [attr.aria-label]="ariaLabel()"
          [attr.aria-labelledby]="ariaLabelledBy() || null"
          [hlmTooltip]="tooltip()"
          (click)="toggle()"
          (keydown)="onTriggerKeydown($event)"
        >
          <span class="dd-trigger-leading">
            @if (leadingIcon()) {
              <ts-icon [name]="leadingIcon()!" [size]="15" class="dd-leading-icon" />
            }
            <span class="dd-trigger-label">{{ selectedLabel() }}</span>
          </span>
          <span class="dd-trigger-trailing">
            @if (badgeText()) {
              <app-tz-badge
                [label]="badgeText()!"
                variant="accent"
                [tooltip]="badgeTooltip()"
              />
            }
            <ts-icon
              name="chevron-down"
              [size]="14"
              class="dd-chevron"
              [class.is-rotated]="isOpen()"
            />
          </span>
        </button>
      }

      @if (isOpen()) {
        <div
          #panelEl
          popover="manual"
          class="dd-panel"
          [class.is-above]="panelCoords().flippedAbove"
          [style.top.px]="panelCoords().top"
          [style.bottom.px]="panelCoords().bottom"
          [style.left.px]="panelCoords().left"
          [style.width.px]="panelCoords().width"
          [style.maxHeight.px]="panelCoords().maxHeight"
        >
          @if (searchable()) {
            <div class="dd-search-row">
              <ts-icon name="search" [size]="14" class="dd-search-icon" />
              <input
                #searchInput
                type="text"
                hlmInput class="dd-search-input"
                [ngModel]="query()"
                (ngModelChange)="onQueryChange($event)"
                (keydown)="onPanelKeydown($event)"
                  [placeholder]="resolvedSearchPlaceholder()"
                  [attr.aria-label]="resolvedSearchPlaceholder()"
                  [attr.aria-activedescendant]="activeOptionDomId()"
                  [attr.aria-controls]="listboxId"
                  role="combobox"
                  [attr.aria-expanded]="true"
                  aria-autocomplete="list"
                  autocomplete="off"
                  spellcheck="false"
                />
                @if (query()) {
                  <button
                    type="button"
                    class="dd-clear-btn"
                    [attr.aria-label]="i18n ? i18n.t('shell.hub.clearSearch') : 'Clear search'"
                    (click)="clearSearch()"
                  >
                    <ts-icon name="x" [size]="14" />
                  </button>
                }
              </div>
            }

            <div
              #listboxEl
              class="dd-list"
              role="listbox"
              tabindex="-1"
              [id]="listboxId"
              [attr.aria-label]="ariaLabel() || resolvedButtonLabel() || (i18n ? i18n.t('shell.fileCard.options') : 'Options')"
              (keydown)="onPanelKeydown($event)"
            >
              @if (filteredOptions().length === 0) {
                <div class="dd-empty">
                  <p class="dd-empty-text">{{ i18n ? i18n.t('timezone.picker.noMatchingOptions') : 'No matching options' }}</p>
                  @if (query()) {
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      (click)="clearSearch()"
                    >
                      {{ i18n ? i18n.t('timezone.picker.resetSearch') : 'Reset search' }}
                    </button>
                  }
                </div>
            } @else {
              @for (opt of filteredOptions(); track opt.value; let idx = $index) {
                <div
                  role="option"
                  class="dd-option"
                  [id]="optionDomId(idx)"
                  [class.is-highlighted]="highlightedIndex() === idx"
                  [class.is-selected]="selectedValue() === opt.value"
                  [class.is-disabled]="!!opt.disabled"
                  [attr.aria-selected]="selectedValue() === opt.value"
                  [attr.aria-disabled]="opt.disabled ? 'true' : null"
                  (mouseenter)="!opt.disabled && highlightedIndex.set(idx)"
                  (click)="!opt.disabled && selectOption(opt)"
                >
                  <span class="dd-opt-main">
                    <span class="dd-opt-label">{{ opt.label }}</span>
                  </span>
                  <span class="dd-opt-right">
                    @if (opt.secondaryText) {
                      <span class="dd-opt-secondary">{{ opt.secondaryText }}</span>
                    }
                    @if (selectedValue() === opt.value) {
                      <ts-icon name="check" [size]="14" class="dd-opt-check" />
                    }
                  </span>
                </div>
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

    .dd-root {
      position: relative;
      width: 100%;
      min-width: 0;
    }

    .dd-trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      height: 40px;
      min-height: 40px;
      padding: 0 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      color: var(--text);
      font-family: var(--ts-font-sans);
      font-size: 13.5px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .dd-trigger:hover {
      border-color: var(--ts-border-hover, var(--accent-border));
      background: var(--surface-hover);
    }

    .dd-trigger.is-open {
      border-color: var(--accent);
    }

    .dd-action-trigger {
      height: 40px;
      min-height: 40px;
      border-radius: var(--ts-radius-control, 12px);
      gap: 8px;
    }

    .dd-action-trigger.is-open {
      border-color: var(--accent);
    }

    .dd-trigger:focus-visible,
    .dd-action-trigger:focus-visible,
    .dd-search-input:focus-visible,
    .dd-clear-btn:focus-visible {
      outline: 2px solid var(--accent) !important;
      outline-offset: 2px !important;
      box-shadow: none !important;
    }

    .dd-trigger-leading {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .dd-leading-icon,
    .dd-icon {
      color: var(--accent-strong, var(--accent));
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .dd-trigger-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .dd-trigger-trailing {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .dd-chevron {
      color: var(--text-3);
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      transition: transform 150ms ease;
    }

    .dd-chevron.is-rotated {
      transform: rotate(180deg);
    }

    /* Fixed Top-Layer Popover Panel */
    .dd-panel {
      position: fixed;
      inset: auto;
      margin: 0;
      z-index: 4000;
      background: var(--ts-surface-raised);
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-inner, 16px);
      box-shadow: var(--ts-shadow-lg, 0 12px 32px rgba(0, 0, 0, 0.22));
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      color: var(--text);
      font-family: var(--ts-font-sans);
      overflow: hidden;
    }

    .dd-search-row {
      position: relative;
      display: flex;
      align-items: center;
      flex-shrink: 0;
    }

    .dd-search-icon {
      position: absolute;
      left: 10px;
      color: var(--text-3);
      pointer-events: none;
      display: inline-flex;
      align-items: center;
    }

    .dd-search-input {
      width: 100%;
      height: 36px;
      min-height: 36px;
      padding: 0 32px;
      font-size: 13px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--text) 5%, var(--ts-surface-raised));
      border: 1px solid var(--border);
      color: var(--text);
    }

    .dd-clear-btn {
      position: absolute;
      right: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--text-3);
      cursor: pointer;
    }

    .dd-clear-btn:hover {
      background: var(--surface-hover);
      color: var(--text);
    }

    .dd-list {
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
      outline: none;
      scrollbar-width: thin;
      scrollbar-color: var(--ts-scrollbar-thumb) transparent;
    }

    .dd-option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 38px;
      padding: 8px 10px;
      border-radius: 10px;
      cursor: pointer;
      font-size: 13.5px;
      color: var(--text);
      user-select: none;
      transition: background-color 120ms ease, color 120ms ease;
    }

    .dd-option:hover:not(.is-disabled),
    .dd-option.is-highlighted:not(.is-disabled) {
      background: var(--surface-hover);
    }

    .dd-option.is-selected {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
      font-weight: 600;
    }

    .dd-option.is-disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }

    .dd-opt-main {
      display: flex;
      align-items: center;
      min-width: 0;
      flex: 1 1 auto;
    }

    .dd-opt-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-variant-numeric: tabular-nums;
    }

    .dd-opt-right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .dd-opt-secondary {
      font-size: 12px;
      color: var(--text-3);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .dd-option.is-selected .dd-opt-secondary {
      color: var(--accent-strong, var(--accent));
    }

    .dd-opt-check {
      color: var(--accent-strong, var(--accent));
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .dd-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 16px 12px;
      text-align: center;
    }

    .dd-empty-text {
      font-size: 13px;
      color: var(--text-2);
      margin: 0;
    }

    @media (max-width: 639px), (pointer: coarse) {
      .dd-option {
        min-height: 44px;
        padding: 10px 12px;
      }
    }
  `],
})
export class DropdownComponent {
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  readonly i18n = inject(ToolI18nService, { optional: true });

  resolvedSearchPlaceholder(): string {
    const raw = this.searchPlaceholder();
    return raw === 'Search...' && this.i18n ? this.i18n.t('timezone.picker.searchDefault') : raw;
  }

  resolvedButtonLabel(): string {
    const raw = this.buttonLabel();
    return raw === 'Add' && this.i18n ? this.i18n.t('timezone.picker.addDefault') : raw;
  }

  readonly instanceId = ++nextDropdownId;
  readonly triggerId = `tzc-dd-trigger-${this.instanceId}`;
  readonly listboxId = `tzc-dd-listbox-${this.instanceId}`;

  readonly options = input.required<DropdownOption[]>();
  readonly selectedValue = input<string>('');
  readonly placeholder = input<string>('Select...');
  readonly variant = input<'select' | 'action'>('select');
  readonly compact = input<boolean>(false);
  readonly buttonLabel = input<string>('Add');
  readonly leadingIcon = input<string | null>(null);
  readonly badgeText = input<string | null>(null);
  readonly badgeTooltip = input<string>('');
  readonly searchable = input<boolean>(false);
  readonly searchPlaceholder = input<string>('Search...');
  readonly ariaLabel = input<string>('');
  readonly ariaLabelledBy = input<string>('');
  readonly tooltip = input<string>('');
  readonly align = input<'left' | 'right'>('left');
  readonly minPanelWidth = input<number>(0);

  readonly valueSelected = output<string>();

  readonly triggerBtnRef = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');
  readonly panelElRef = viewChild<ElementRef<HTMLDivElement>>('panelEl');
  readonly searchInputRef = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  readonly listboxElRef = viewChild<ElementRef<HTMLDivElement>>('listboxEl');

  readonly isOpen = signal(false);
  readonly query = signal('');
  readonly highlightedIndex = signal(0);
  readonly panelCoords = signal<{
    top: number | null;
    bottom: number | null;
    left: number;
    width: number;
    maxHeight: number;
    flippedAbove: boolean;
  }>({
    top: 0,
    bottom: null,
    left: 0,
    width: 240,
    maxHeight: 280,
    flippedAbove: false,
  });

  private typeBuffer = '';
  private typeTimer: ReturnType<typeof setTimeout> | null = null;
  private openAnchorRect: { top: number; left: number } | null = null;
  private cleanupGlobalListeners: (() => void) | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.teardownListeners();
      if (this.typeTimer) clearTimeout(this.typeTimer);
    });
  }

  readonly selectedLabel = computed(() => {
    const val = this.selectedValue();
    const found = this.options().find((o) => o.value === val);
    if (found) return found.label;
    const ph = this.placeholder();
    return ph === 'Select...' && this.i18n ? this.i18n.t('timezone.picker.selectDefault') : ph;
  });

  readonly filteredOptions = computed(() => {
    const opts = this.options();
    if (!this.searchable()) return opts;
    const q = this.query().trim().toLowerCase();
    if (!q) return opts;
    return opts.filter((o) => {
      const hay = `${o.label} ${o.secondaryText ?? ''} ${o.value} ${o.searchText ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  });

  optionDomId(idx: number): string {
    return `tzc-dd-${this.instanceId}-opt-${idx}`;
  }

  activeOptionDomId(): string | null {
    const opts = this.filteredOptions();
    const idx = this.highlightedIndex();
    if (!this.isOpen() || idx < 0 || idx >= opts.length) return null;
    return this.optionDomId(idx);
  }

  toggle(): void {
    if (this.isOpen()) {
      this.close(false);
    } else {
      this.open();
    }
  }

  open(): void {
    this.query.set('');
    const opts = this.options();
    const selectedIdx = opts.findIndex((o) => o.value === this.selectedValue() && !o.disabled);
    const firstEnabled = opts.findIndex((o) => !o.disabled);
    this.highlightedIndex.set(selectedIdx >= 0 ? selectedIdx : Math.max(0, firstEnabled));

    this.updatePanelPosition();
    this.isOpen.set(true);

    if (isPlatformBrowser(this.platformId)) {
      this.attachGlobalListeners();
      setTimeout(() => {
        const panel = this.panelElRef()?.nativeElement as (HTMLDivElement & { showPopover?: () => void }) | undefined;
        if (panel && typeof panel.showPopover === 'function') {
          try {
            panel.showPopover();
          } catch {
            // ignore if already open or unsupported
          }
        }
        this.updatePanelPosition();
        if (this.searchable()) {
          this.searchInputRef()?.nativeElement?.focus();
        } else {
          this.listboxElRef()?.nativeElement?.focus({ preventScroll: true });
        }
        this.scrollHighlightedIntoView();
      }, 0);
    }
  }

  close(restoreFocus = false): void {
    if (!this.isOpen()) return;
    const panel = this.panelElRef()?.nativeElement as (HTMLDivElement & { hidePopover?: () => void }) | undefined;
    if (panel && typeof panel.hidePopover === 'function') {
      try {
        panel.hidePopover();
      } catch {
        // ignore
      }
    }
    this.isOpen.set(false);
    this.teardownListeners();
    if (restoreFocus) {
      this.triggerBtnRef()?.nativeElement?.focus();
    }
  }

  selectOption(opt: DropdownOption): void {
    if (opt.disabled) return;
    this.valueSelected.emit(opt.value);
    this.close(true);
  }

  onQueryChange(val: string): void {
    this.query.set(val);
    const firstEnabled = this.filteredOptions().findIndex((o) => !o.disabled);
    this.highlightedIndex.set(Math.max(0, firstEnabled));
  }

  clearSearch(): void {
    this.query.set('');
    const firstEnabled = this.filteredOptions().findIndex((o) => !o.disabled);
    this.highlightedIndex.set(Math.max(0, firstEnabled));
    this.searchInputRef()?.nativeElement?.focus();
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    const key = event.key;
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
      } else {
        const opt = this.filteredOptions()[this.highlightedIndex()];
        if (opt && !opt.disabled) this.selectOption(opt);
      }
      return;
    }

    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
      }
      this.navigateByKey(key);
      return;
    }

    if (key === 'Escape' && this.isOpen()) {
      event.preventDefault();
      this.close(true);
      return;
    }

    if (!this.searchable() && key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      this.handleTypeahead(key);
    }
  }

  onPanelKeydown(event: KeyboardEvent): void {
    const key = event.key;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return;
    }

    if (key === 'Tab') {
      this.close(false);
      return;
    }

    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault();
      this.navigateByKey(key);
      return;
    }

    if (key === 'Enter' || (!this.searchable() && key === ' ')) {
      event.preventDefault();
      const opts = this.filteredOptions();
      const chosen = opts[this.highlightedIndex()];
      if (chosen && !chosen.disabled) {
        this.selectOption(chosen);
      }
      return;
    }

    if (!this.searchable() && key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.handleTypeahead(key);
    }
  }

  private navigateByKey(key: string): void {
    const opts = this.filteredOptions();
    if (!opts.length) return;
    const enabledIndices = opts
      .map((o, i) => (o.disabled ? -1 : i))
      .filter((i) => i >= 0);
    if (!enabledIndices.length) return;

    const current = this.highlightedIndex();
    if (key === 'Home') {
      this.highlightedIndex.set(enabledIndices[0]);
    } else if (key === 'End') {
      this.highlightedIndex.set(enabledIndices[enabledIndices.length - 1]);
    } else if (key === 'ArrowDown') {
      const pos = enabledIndices.indexOf(current);
      const nextPos = pos >= 0 ? (pos + 1) % enabledIndices.length : 0;
      this.highlightedIndex.set(enabledIndices[nextPos]);
    } else if (key === 'ArrowUp') {
      const pos = enabledIndices.indexOf(current);
      const prevPos = pos >= 0 ? (pos - 1 + enabledIndices.length) % enabledIndices.length : enabledIndices.length - 1;
      this.highlightedIndex.set(enabledIndices[prevPos]);
    }
    this.scrollHighlightedIntoView();
  }

  private handleTypeahead(char: string): void {
    this.typeBuffer += char.toLowerCase();
    if (this.typeTimer) clearTimeout(this.typeTimer);
    this.typeTimer = setTimeout(() => {
      this.typeBuffer = '';
    }, 600);

    const opts = this.filteredOptions();
    let matchIdx = opts.findIndex(
      (o) => !o.disabled && o.label.toLowerCase().startsWith(this.typeBuffer)
    );
    if (matchIdx < 0) {
      matchIdx = opts.findIndex(
        (o) => !o.disabled && o.label.toLowerCase().includes(this.typeBuffer)
      );
    }
    if (matchIdx >= 0) {
      if (!this.isOpen()) {
        this.open();
      }
      this.highlightedIndex.set(matchIdx);
      this.scrollHighlightedIntoView();
    }
  }

  private scrollHighlightedIntoView(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    setTimeout(() => {
      const id = this.activeOptionDomId();
      if (!id) return;
      const el = document.getElementById(id);
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
    }, 0);
  }

  private updatePanelPosition(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const trigger = this.triggerBtnRef()?.nativeElement;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    this.openAnchorRect = { top: rect.top, left: rect.left };

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const minDesired = Math.max(rect.width, this.minPanelWidth() || (this.searchable() ? 310 : 148));
    const width = Math.min(minDesired, viewportW - 24);

    let left = this.align() === 'right' ? rect.right - width : rect.left;
    left = Math.max(12, Math.min(left, viewportW - width - 12));

    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const desiredHeight = 290;
    const flippedAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(desiredHeight, flippedAbove ? spaceAbove : spaceBelow));

    this.panelCoords.set({
      top: flippedAbove ? null : rect.bottom + 6,
      bottom: flippedAbove ? viewportH - rect.top + 6 : null,
      left,
      width,
      maxHeight,
      flippedAbove,
    });
  }

  private attachGlobalListeners(): void {
    this.teardownListeners();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const trigger = this.triggerBtnRef()?.nativeElement;
      const panel = this.panelElRef()?.nativeElement;
      if (trigger?.contains(target) || panel?.contains(target)) {
        return;
      }
      this.close(false);
    };

    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      const panel = this.panelElRef()?.nativeElement;
      if (panel && target && (panel === target || panel.contains(target))) {
        return; // Allow scrolling inside the dropdown list itself
      }
      const trigger = this.triggerBtnRef()?.nativeElement;
      if (trigger && this.openAnchorRect) {
        const cur = trigger.getBoundingClientRect();
        if (Math.abs(cur.top - this.openAnchorRect.top) > 4 || Math.abs(cur.left - this.openAnchorRect.left) > 4) {
          this.close(false);
        }
      }
    };

    const onResize = () => {
      if (this.isOpen()) {
        this.updatePanelPosition();
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize, { passive: true });

    this.cleanupGlobalListeners = () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }

  private teardownListeners(): void {
    if (this.cleanupGlobalListeners) {
      this.cleanupGlobalListeners();
      this.cleanupGlobalListeners = null;
    }
  }
}
