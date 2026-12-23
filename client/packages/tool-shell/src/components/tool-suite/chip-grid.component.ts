// packages/tool-shell/src/components/tool-suite/chip-grid.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  computed,
  effect,
  OnInit,
  OnDestroy,
  PLATFORM_ID,
  inject
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { TsTooltipDirective } from '../primitive/ts-tooltip.directive';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
export interface PresetChipItem {
  id: string;
  label: string;
  title?: string;
  ariaLabel?: string;
  presetValue?: string;
  payload?: unknown;
}

@Component({
  selector: 'ts-chip-grid',
  standalone: true,
  imports: [CommonModule, TsTooltipDirective, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (activeChips().length > 0) {
      <div
        class="popular-conversions-wrapper"
        (mouseenter)="isHovered.set(true)"
        (mouseleave)="isHovered.set(false)"
        (focusin)="isFocused.set(true)"
        (focusout)="isFocused.set(false)"
      >
        @if (label()) {
          <span class="popular-section-label">{{ resolveText(label()) }}</span>
        }

        <div
          class="popular-crossfade-stage"
          [class.is-static]="!hasMultipleGroups()"
          role="region"
          [attr.aria-label]="resolveText(ariaLabel())"
        >
          @if (hasMultipleGroups() && previousGroupIndex() !== null && !isReducedMotion()) {
            <div class="popular-grid-group is-cycling is-exiting" aria-hidden="true">
              @for (chip of groups()[previousGroupIndex()!]; track chip.id) {
                <button type="button" tabindex="-1" class="popular-chip-btn">
                  <span class="popular-chip-name">{{ resolveText(chip.label) }}</span>
                </button>
              }
            </div>
          }

          <div
            class="popular-grid-group"
            [class.is-cycling]="hasMultipleGroups()"
            [class.is-entering]="hasMultipleGroups() && previousGroupIndex() !== null && !isReducedMotion()"
          >
            @for (chip of activeChips(); track chip.id) {
              <button
                type="button"
                class="popular-chip-btn"
                [class.is-active]="activeChipId() === chip.id"
                [tsTooltip]="resolveText(chip.title || '')"
                [attr.aria-label]="resolveText(chip.ariaLabel || chip.label)"
                [attr.aria-pressed]="activeChipId() === chip.id"
                (click)="chipSelected.emit(chip)"
              >
                <span class="popular-chip-name">{{ resolveText(chip.label) }}</span>
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .popular-conversions-wrapper {
      width: 100%;
      max-width: 580px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
    }

    .popular-section-label {
      font-size: var(--tool-type-label-size, 12px);
      line-height: var(--tool-type-label-lh, 16px);
      font-weight: var(--tool-type-label-weight, 600);
      text-transform: uppercase;
      letter-spacing: var(--tool-type-label-tracking, 0.06em);
      color: var(--text-3, #64748B);
      user-select: none;
      margin-bottom: 12px;
    }

    :host-context([data-theme="dark"]) .popular-section-label,
    [data-theme="dark"] .popular-section-label {
      color: #A1A1AA;
    }

    .popular-crossfade-stage {
      position: relative;
      width: 100%;
      min-height: 92px;
      overflow: visible;
    }

    .popular-crossfade-stage.is-static {
      min-height: auto;
    }

    .popular-grid-group {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      width: 100%;
      padding: 4px;
      box-sizing: border-box;
      will-change: transform, opacity, filter;
    }

    .popular-grid-group.is-cycling {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
    }

    .popular-grid-group.is-entering {
      animation: popularSoftFadeIn 900ms ease-in-out forwards;
    }

    .popular-grid-group.is-exiting {
      animation: popularSoftFadeOut 900ms ease-in-out forwards;
      pointer-events: none;
    }

    @keyframes popularSoftFadeIn {
      from {
        opacity: 0;
        transform: translateY(6px);
        filter: blur(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
    }

    @keyframes popularSoftFadeOut {
      from {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
      to {
        opacity: 0;
        transform: translateY(-6px);
        filter: blur(4px);
      }
    }

    .popular-chip-btn {
      height: var(--tool-chip-height, 36px);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 14px;
      border-radius: var(--tool-radius-pill, 999px);
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border-subtle, #E2E8F0);
      color: var(--text, #1E293B);
      font-family: var(--tool-font-family, inherit);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      transition: background-color 150ms cubic-bezier(0.16, 1, 0.3, 1),
                  border-color 150ms cubic-bezier(0.16, 1, 0.3, 1),
                  color 150ms cubic-bezier(0.16, 1, 0.3, 1),
                  box-shadow 150ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    :host-context([data-theme="dark"]) .popular-chip-btn,
    [data-theme="dark"] .popular-chip-btn {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    }

    .popular-chip-btn:hover:not(.is-active) {
      border-color: var(--tool-accent, var(--accent, #2563EB));
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      color: var(--tool-accent, var(--accent, #2563EB));
    }

    .popular-chip-btn.is-active {
      background: var(--tool-accent, var(--accent, #2563EB));
      border-color: var(--tool-accent, var(--accent, #2563EB));
      color: var(--tool-accent-contrast, #FFFFFF);
      box-shadow: 0 2px 8px rgba(37, 99, 235, 0.25);
    }

    .popular-chip-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    @media (max-width: 640px) {
      .popular-crossfade-stage {
        min-height: 140px;
      }

      .popular-grid-group {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      .popular-chip-btn {
        flex: 0 1 auto;
        max-width: 100%;
      }
    }
  `]
})
export class ChipGridComponent implements OnInit, OnDestroy {
  readonly label = input<string>('POPULAR CONVERSIONS');
  readonly ariaLabel = input<string>('Popular options');
  readonly chips = input<PresetChipItem[]>([]);
  readonly groups = input<PresetChipItem[][]>([]);
  readonly cycleIntervalMs = input<number>(5000);
  readonly paused = input<boolean>(false);
  readonly activeChipId = input<string | null>(null);

  readonly chipSelected = output<PresetChipItem>();

  readonly currentGroupIndex = signal<number>(0);
  readonly previousGroupIndex = signal<number | null>(null);
  readonly isHovered = signal<boolean>(false);
  readonly isFocused = signal<boolean>(false);
  readonly isReducedMotion = signal<boolean>(false);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private cycleTimer: ReturnType<typeof setInterval> | null = null;
  private animTimer: ReturnType<typeof setTimeout> | null = null;
  private activeIntervalMs = 0;

  resolveText(val: string): string {
    if (!val || !this.i18n) return val || '';
    this.i18n.locale();
    if (this.i18n.hasKey(val)) return this.i18n.t(val);
    if (val === 'POPULAR CONVERSIONS') return this.i18n.t('shell.chipGrid.popularConversions');
    if (val === 'Popular options') return this.i18n.t('shell.chipGrid.popularOptions');
    return val;
  }

  readonly hasMultipleGroups = computed(() => this.groups().length > 1);

  readonly activeChips = computed<PresetChipItem[]>(() => {
    const g = this.groups();
    if (g.length > 0) {
      return g[this.currentGroupIndex()] || g[0] || [];
    }
    return this.chips();
  });

  constructor() {
    effect(() => {
      const groupCount = this.groups().length;
      const intervalMs = this.cycleIntervalMs();
      if (!isPlatformBrowser(this.platformId)) return;

      if (this.currentGroupIndex() >= groupCount && groupCount > 0) {
        this.currentGroupIndex.set(0);
        this.previousGroupIndex.set(null);
      }

      if (groupCount > 1) {
        if (!this.cycleTimer || this.activeIntervalMs !== intervalMs) {
          if (this.cycleTimer) clearInterval(this.cycleTimer);
          this.activeIntervalMs = intervalMs;
          this.cycleTimer = setInterval(() => {
            if (!this.paused() && !this.isHovered() && !this.isFocused()) {
              this.advanceGroup();
            }
          }, intervalMs);
        }
      } else if (this.cycleTimer) {
        clearInterval(this.cycleTimer);
        this.cycleTimer = null;
        this.activeIntervalMs = 0;
      }
    });
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.isReducedMotion.set(
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
    );
  }

  ngOnDestroy(): void {
    if (this.cycleTimer) {
      clearInterval(this.cycleTimer);
      this.cycleTimer = null;
    }
    if (this.animTimer) {
      clearTimeout(this.animTimer);
      this.animTimer = null;
    }
  }

  private advanceGroup(): void {
    const g = this.groups();
    if (g.length <= 1) return;

    const current = this.currentGroupIndex();
    const next = (current + 1) % g.length;
    this.previousGroupIndex.set(current);
    this.currentGroupIndex.set(next);

    if (this.animTimer) clearTimeout(this.animTimer);
    this.animTimer = setTimeout(() => {
      this.previousGroupIndex.set(null);
      this.animTimer = null;
    }, this.isReducedMotion() ? 60 : 920);
  }
}
