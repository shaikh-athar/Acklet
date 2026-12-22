// packages/tool-shell/src/components/tool-suite/tool-header.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsAckletLogoComponent } from '../icon/ts-acklet-logo.component';
import { ToolMappedIconComponent, resolveToolIconEntry } from '@acklet/icons';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
export type ToolHeaderTab = 'tool' | 'about' | 'how-to-use' | 'faq' | 'related';

@Component({
  selector: 'app-tool-header',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsAckletLogoComponent, ToolMappedIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="tool-header-bar">
      <!-- Left: Breadcrumb -->
      <div class="tool-breadcrumb">
        <a href="/" class="crumb-brand" [attr.aria-label]="i18n.t('shell.topbar.hubLabel')">
          <ts-acklet-logo [size]="18" class="crumb-icon" />
          <span class="crumb-brand-text">Acklet</span>
        </a>
        <span class="crumb-sep">/</span>
        <span
          class="crumb-tool"
          (pointerenter)="toolHovered.set(true)"
          (pointerleave)="toolHovered.set(false)"
        >
          @if (resolvedToolIconId(); as iconId) {
            <app-tool-mapped-icon [toolId]="iconId" [size]="17" [active]="toolHovered()" class="crumb-tool-icon" />
          }
          <span class="crumb-tool-name">{{ resolvedDisplayName() }}</span>
        </span>
      </div>

      <!-- Center: Fixed 5 Canonical Tabs -->
      <nav
        #navTrack
        class="tool-nav-tabs"
        [class.has-pill]="isPillReady()"
        [attr.aria-label]="i18n.t('shell.topbar.sectionsAria')"
      >
        <div
          class="nav-tab-active-pill"
          [class.is-ready]="isPillReady()"
          [style.transform]="pillTransform()"
          [style.width.px]="pillWidth()"
          aria-hidden="true"
        ></div>
        @for (tab of tabs(); track tab.id) {
          <button
            #navTabBtns
            type="button"
            class="nav-tab-btn"
            [class.is-active]="activeTab() === tab.id"
            (click)="selectTab(tab.id)"
            [attr.aria-current]="activeTab() === tab.id ? 'page' : null"
          >
            <span>{{ tab.label }}</span>
          </button>
        }
      </nav>

      <!-- Right: Share and Save Actions -->
      <div class="tool-header-actions">
        <button
          type="button"
          class="header-action-btn btn-share"
          (click)="shareClicked.emit()"
          [title]="i18n.t('shell.toolHeader.shareTitle')"
          [attr.aria-label]="i18n.t('shell.toolHeader.shareTitle')"
        >
          <ts-icon name="share-2" [size]="15" />
          <span class="action-label hide-xs">{{ i18n.t('shell.drawer.shareTitle') }}</span>
        </button>

        <button
          type="button"
          class="header-action-btn btn-save"
          [class.is-saved]="isSaved()"
          (click)="saveToggled.emit(!isSaved())"
          [title]="isSaved() ? i18n.t('shell.toolHeader.savedFavTitle') : i18n.t('shell.toolHeader.saveFavTitle')"
          [attr.aria-label]="isSaved() ? 'Saved to Favorites' : 'Save tool'"
        >
          <ts-icon [name]="isSaved() ? 'star' : 'star'" [size]="15" [class.is-filled]="isSaved()" />
          <span class="action-label">{{ isSaved() ? 'Saved' : 'Save' }}</span>
        </button>
      </div>
    </header>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tool-header-bar {
      height: var(--tool-header-height, 56px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 0 var(--tool-content-padding, 24px);
      max-width: var(--tool-page-max-width, 1280px);
      margin: 0 auto;
      box-sizing: border-box;
      font-family: var(--tool-font-family, inherit);
    }

    /* ── Breadcrumb ── */
    .tool-breadcrumb {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
    }

    .crumb-brand {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--text, #0F172A);
      text-decoration: none;
      transition: opacity 150ms ease;
    }

    :host-context([data-theme="dark"]) .crumb-brand,
    [data-theme="dark"] .crumb-brand {
      color: #F8FAFC;
    }

    .crumb-brand:hover {
      opacity: 0.8;
    }

    .crumb-icon {
      color: inherit;
    }

    .crumb-sep {
      color: var(--text-muted, #94A3B8);
    }

    .crumb-tool {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--text, #0F172A);
    }

    :host-context([data-theme="dark"]) .crumb-tool,
    [data-theme="dark"] .crumb-tool {
      color: #F8FAFC;
    }

    .crumb-tool-icon {
      color: inherit;
      flex-shrink: 0;
    }

    .crumb-tool-name {
      color: inherit;
    }

    /* ── Tabs (Strict 5 Canonical) ── */
    .tool-nav-tabs {
      position: relative;
      display: flex;
      align-items: center;
      gap: 4px;
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.04));
      padding: 3px;
      border-radius: var(--tool-radius-pill, 999px);
      border: 1px solid var(--border-subtle, #E2E8F0);
    }

    :host-context([data-theme="dark"]) .tool-nav-tabs,
    [data-theme="dark"] .tool-nav-tabs {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.08);
    }

    .nav-tab-active-pill {
      position: absolute;
      top: 3px;
      left: 0;
      height: calc(100% - 6px);
      border-radius: var(--tool-radius-pill, 999px);
      background: #FFFFFF;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
      pointer-events: none;
      opacity: 0;
      z-index: 1;
      transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  width 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  opacity 160ms ease;
    }

    .nav-tab-active-pill.is-ready {
      opacity: 1;
    }

    :host-context([data-theme="dark"]) .nav-tab-active-pill,
    [data-theme="dark"] .nav-tab-active-pill {
      background: #27272A;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    }

    .nav-tab-btn {
      position: relative;
      z-index: 2;
      height: 30px;
      padding: 0 14px;
      border-radius: var(--tool-radius-pill, 999px);
      border: none;
      background: transparent;
      color: var(--text-muted, #64748B);
      font-family: var(--tool-font-family, inherit);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: color 150ms ease, background-color 150ms ease, transform 120ms cubic-bezier(0.22, 1, 0.36, 1);
      white-space: nowrap;
    }

    .nav-tab-btn:active {
      transform: scale(0.97);
    }

    :host-context([data-theme="dark"]) .nav-tab-btn,
    [data-theme="dark"] .nav-tab-btn {
      color: #94A3B8;
    }

    .nav-tab-btn:hover:not(.is-active) {
      color: var(--text, #0F172A);
      background: rgba(0, 0, 0, 0.04);
    }

    :host-context([data-theme="dark"]) .nav-tab-btn:hover:not(.is-active),
    [data-theme="dark"] .nav-tab-btn:hover:not(.is-active) {
      color: #FFFFFF;
      background: rgba(255, 255, 255, 0.05);
    }

    .nav-tab-btn.is-active {
      background: #FFFFFF;
      color: var(--tool-accent, #2563EB);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
    }

    .tool-nav-tabs.has-pill .nav-tab-btn.is-active {
      background: transparent;
      box-shadow: none;
    }

    :host-context([data-theme="dark"]) .nav-tab-btn.is-active,
    [data-theme="dark"] .nav-tab-btn.is-active {
      background: #27272A;
      color: #FFFFFF;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    }

    :host-context([data-theme="dark"]) .tool-nav-tabs.has-pill .nav-tab-btn.is-active,
    [data-theme="dark"] .tool-nav-tabs.has-pill .nav-tab-btn.is-active {
      background: transparent;
      box-shadow: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .nav-tab-active-pill,
      .nav-tab-btn {
        transition: none !important;
      }
    }

    /* ── Right Actions: Share & Save ── */
    .tool-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .header-action-btn {
      height: 36px;
      padding: 0 14px;
      border-radius: var(--tool-radius-control, 12px);
      font-family: var(--tool-font-family, inherit);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      transition: all 150ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    .btn-share {
      background: transparent;
      border: 1px solid var(--border-subtle, #E2E8F0);
      color: var(--text, #0F172A);
    }

    :host-context([data-theme="dark"]) .btn-share,
    [data-theme="dark"] .btn-share {
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .btn-share:hover {
      background: rgba(0, 0, 0, 0.04);
      border-color: var(--text-muted, #94A3B8);
    }

    :host-context([data-theme="dark"]) .btn-share:hover,
    [data-theme="dark"] .btn-share:hover {
      background: rgba(255, 255, 255, 0.06);
    }

    /* Save button: Exactly Outlined (Save) vs Filled Accent (Saved) */
    .btn-save {
      background: transparent;
      border: 1px solid var(--border-subtle, #E2E8F0);
      color: var(--text, #0F172A);
    }

    :host-context([data-theme="dark"]) .btn-save,
    [data-theme="dark"] .btn-save {
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .btn-save:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    .btn-save.is-saved {
      background: var(--tool-accent, #2563EB) !important;
      border-color: var(--tool-accent, #2563EB) !important;
      color: var(--tool-accent-contrast, #FFFFFF) !important;
      box-shadow: 0 2px 8px rgba(37, 99, 235, 0.3);
    }

    .btn-save.is-saved .is-filled {
      fill: currentColor;
    }

    @media (max-width: 860px) {
      .tool-nav-tabs {
        display: none;
      }
    }

    @media (max-width: 500px) {
      .hide-xs {
        display: none;
      }
      .header-action-btn {
        padding: 0 10px;
      }
    }
  `]
})
export class ToolHeaderComponent implements AfterViewInit {
  readonly i18n = inject(ToolI18nService);
  readonly toolName = input.required<string>();
  readonly toolId = input<string | null>(null);
  readonly activeTab = input<ToolHeaderTab>('tool');
  readonly toolHovered = signal<boolean>(false);
  readonly resolvedDisplayName = computed<string>(() => {
    this.i18n.locale();
    const id = this.toolId();
    if (id && this.i18n.hasKey(`tools.${id}.name`)) {
      return this.i18n.t(`tools.${id}.name`);
    }
    return this.toolName();
  });
  readonly resolvedToolIconId = computed<string>(() => {
    const id = this.toolId();
    if (id && resolveToolIconEntry(id)) return id;
    const byName = this.toolName()?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (byName && resolveToolIconEntry(byName)) return byName;
    return '';
  });
  readonly isSaved = input<boolean>(false);

  readonly tabSelected = output<ToolHeaderTab>();
  readonly shareClicked = output<void>();
  readonly saveToggled = output<boolean>();

  readonly navTrack = viewChild<ElementRef<HTMLElement>>('navTrack');
  readonly navTabBtns = viewChildren<ElementRef<HTMLButtonElement>>('navTabBtns');

  readonly pillX = signal<number>(0);
  readonly pillWidth = signal<number>(0);
  readonly isPillReady = signal<boolean>(false);
  readonly pillTransform = computed<string>(() => `translate3d(${this.pillX()}px, 0, 0)`);

  readonly tabs = computed<Array<{ id: ToolHeaderTab; label: string }>>(() => {
    this.i18n.locale();
    return [
      { id: 'tool', label: this.i18n.t('shell.nav.tool') },
      { id: 'about', label: this.i18n.t('shell.nav.about') },
      { id: 'how-to-use', label: this.i18n.t('shell.nav.howToUse') },
      { id: 'faq', label: this.i18n.t('shell.nav.faq') },
      { id: 'related', label: this.i18n.t('shell.nav.related') }
    ];
  });

  constructor() {
    effect(() => {
      void this.activeTab();
      void this.tabs();
      queueMicrotask(() => this.updateActivePill());
    });
  }

  ngAfterViewInit(): void {
    this.updateActivePill();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateActivePill();
  }

  private updateActivePill(): void {
    const idx = this.tabs().findIndex((t) => t.id === this.activeTab());
    const btns = this.navTabBtns();
    const activeEl = idx >= 0 ? btns[idx]?.nativeElement : undefined;
    if (!activeEl || activeEl.offsetWidth === 0) return;
    this.pillX.set(activeEl.offsetLeft);
    this.pillWidth.set(activeEl.offsetWidth);
    this.isPillReady.set(true);
  }

  selectTab(tabId: ToolHeaderTab): void {
    this.tabSelected.emit(tabId);
  }
}
