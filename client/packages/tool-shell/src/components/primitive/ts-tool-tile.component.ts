// packages/tool-shell/src/components/primitive/ts-tool-tile.component.ts
import { Component, input, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { getCategoryAccent, resolveToolIconEntry, ToolMappedIconComponent } from '@acklet/icons';
import { ToolThemeService } from '../../services/tool-theme.service';
import { TsIconComponent } from '../icon/ts-icon.component';

@Component({
  selector: 'ts-tool-tile',
  standalone: true,
  imports: [CommonModule, TsIconComponent, ToolMappedIconComponent],
  template: `
    @if (flat()) {
      @if (hasMappedIcon()) {
        <app-tool-mapped-icon [toolId]="mappedToolId()!" [size]="size()" [active]="active()" class="ts-tile-flat-icon" />
      } @else if (icon()) {
        <ts-icon [name]="icon()!" [size]="size()" class="ts-tile-flat-icon" />
      } @else {
        <span class="ts-tile-fallback">{{ fallbackChar() }}</span>
      }
    } @else {
      <div
        class="ts-tile-box"
        [class.is-categorized]="variant() === 'solid' && hasMappedIcon()"
        [class.is-neutral]="variant() === 'neutral'"
        [class.is-active]="active()"
        [attr.data-cat]="variant() === 'solid' ? resolvedCategoryKey() : null"
        [attr.data-cat-accent]="variant() === 'solid' ? resolvedAccentKey() : null"
        [style.width.px]="size()"
        [style.height.px]="size()"
        [style.border-radius.px]="size() <= 28 ? 8 : 12"
        [style.--tile-bg]="variant() === 'solid' ? tilePalette()?.solidBg : null"
        [style.--tile-hover-bg]="variant() === 'solid' ? tilePalette()?.solidHover : null"
        [style.--tile-fg]="variant() === 'solid' ? tilePalette()?.solidInk : null"
        [attr.aria-hidden]="true"
      >
        @if (variant() === 'solid') {
          <span class="ts-tile-grad-layer" aria-hidden="true"></span>
        }
        <span class="ts-tile-mark-wrap">
          @if (hasMappedIcon()) {
            <app-tool-mapped-icon [toolId]="mappedToolId()!" [size]="iconSize()" [active]="active()" />
          } @else if (icon()) {
            <ts-icon [name]="icon()!" [size]="iconSize()" />
          } @else {
            <span class="ts-tile-fallback">{{ fallbackChar() }}</span>
          }
        </span>
      </div>
    }
  `,
  styles: [`
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    .ts-tile-box {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      isolation: isolate;
      background: var(--row-tile-bg, #334155);
      border: 1px solid transparent;
      color: var(--cat-ink, var(--row-tile-ink, #FFFFFF));
      box-shadow: none;
      flex-shrink: 0;
    }
    .ts-tile-grad-layer {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background: linear-gradient(
        135deg,
        var(--cat-from, var(--tile-bg, #2563EB)),
        var(--cat-to, var(--tile-hover-bg, #1D4ED8))
      );
      background-size: 200% 200%;
      background-position: 0% 50%;
      opacity: 0;
      transform: scale(0.92);
      will-change: transform, opacity;
      pointer-events: none;
      z-index: 0;
    }
    .ts-tile-mark-wrap {
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: inherit;
    }
    .ts-tile-box.is-categorized {
      background: var(--tile-bg, var(--row-tile-bg, #15803D));
      border-color: transparent;
      color: var(--cat-ink, var(--tile-fg, var(--row-tile-ink, #FFFFFF)));
      box-shadow: none;
    }
    :host-context([data-theme="dark"]) .ts-tile-box:not(.is-categorized) {
      background: var(--row-tile-bg, #334155);
      border-color: transparent;
      color: var(--row-tile-ink, #FFFFFF);
      box-shadow: none;
    }
    :host-context([data-theme="dark"]) .ts-tile-box.is-categorized {
      background: var(--tile-bg, var(--row-tile-bg, #15803D));
      border-color: transparent;
      color: var(--cat-ink, var(--tile-fg, var(--row-tile-ink, #FFFFFF)));
      box-shadow: none;
    }
    .ts-tile-box.is-categorized:hover .ts-tile-grad-layer,
    .ts-tile-box.is-categorized:focus-visible .ts-tile-grad-layer,
    .ts-tile-box.is-categorized.is-active .ts-tile-grad-layer {
      opacity: 1;
      transform: scale(1);
      background-position: 100% 50%;
    }
    .ts-tile-box.is-neutral {
      background: var(--ts-surface-inset, #F1F5F9);
      border-color: var(--ts-border, rgba(15, 23, 42, 0.08));
      color: var(--text-2, #334155);
      box-shadow: none;
    }
    .ts-tile-box.is-neutral.is-active {
      background: var(--accent-soft, rgba(37, 99, 235, 0.1));
      border-color: var(--accent-border, rgba(37, 99, 235, 0.25));
      color: var(--tool-accent, var(--accent-strong, #2563EB));
    }
    :host-context([data-theme="dark"]) .ts-tile-box.is-neutral {
      background: var(--ts-surface-inset, #27272A);
      border-color: var(--ts-border, rgba(255, 255, 255, 0.1));
      color: var(--text-2, #CBD5E1);
    }
    :host-context([data-theme="dark"]) .ts-tile-box.is-neutral.is-active {
      background: var(--accent-soft, rgba(59, 130, 246, 0.16));
      border-color: var(--accent-border, rgba(59, 130, 246, 0.32));
      color: var(--tool-accent, var(--accent-strong, #60A5FA));
    }

    @media (prefers-reduced-motion: no-preference) {
      .ts-tile-box {
        transition: background-color 180ms ease, color 180ms ease, transform 180ms ease;
      }
      .ts-tile-grad-layer {
        transition:
          opacity 320ms cubic-bezier(0.22, 1, 0.36, 1),
          transform 320ms cubic-bezier(0.22, 1, 0.36, 1),
          background-position 600ms ease-in-out;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-tile-box {
        transition: none !important;
      }
      .ts-tile-grad-layer {
        transition: none !important;
        transform: none !important;
        background-position: 50% 50% !important;
      }
    }

    .ts-tile-fallback {
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13px;
      font-weight: 700;
      text-transform: uppercase;
      color: inherit;
    }
  `]
})
export class TsToolTileComponent {
  private readonly themeService = inject(ToolThemeService, { optional: true });

  readonly toolId = input<string | null>(null);
  readonly icon = input<string | null>(null);
  readonly name = input<string>('Tool');
  readonly size = input<number>(44);
  readonly category = input<string | null>(null);
  readonly active = input<boolean>(false);

  readonly flat = input<boolean>(false);
  readonly variant = input<'solid' | 'neutral'>('solid');

  readonly mappedEntry = computed(() => {
    const id = this.toolId();
    if (id) {
      const entry = resolveToolIconEntry(id);
      if (entry) return entry;
    }
    const iconName = this.icon();
    if (iconName) {
      const entry = resolveToolIconEntry(iconName);
      if (entry) return entry;
    }
    return null;
  });

  readonly mappedToolId = computed(() => this.mappedEntry()?.toolId ?? null);
  readonly hasMappedIcon = computed(() => !!this.mappedEntry());

  readonly resolvedCategoryKey = computed(() =>
    (this.mappedEntry()?.category ?? this.category() ?? 'utilities').trim().toLowerCase()
  );

  readonly resolvedAccentKey = computed(() => this.mappedEntry()?.accentColor ?? null);

  readonly tilePalette = computed(() => {
    const key = this.mappedToolId() || this.category();
    if (!key) return null;
    const mode = this.themeService?.effectiveTheme() === 'dark' ? 'dark' : 'light';
    return getCategoryAccent(key, mode);
  });

  readonly iconSize = computed(() => this.flat() ? this.size() : Math.max(14, Math.round(this.size() * 0.55)));
  readonly fallbackChar = computed(() => (this.name() ? this.name().charAt(0) : 'T'));
}
