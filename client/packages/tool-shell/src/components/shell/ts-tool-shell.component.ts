// packages/tool-shell/src/components/shell/ts-tool-shell.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolRegistryItem } from '@acklet/tool-registry';
import { ToolShellConfig } from '../../models/tool-shell.models';
import { ResponsiveService } from '../../services/responsive.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { ToolLayoutComponent } from './ts-shell.component';
import { ToolAdSlotComponent } from '../ad-slot/tool-ad-slot.component';
import { ToolInfoTabsComponent, ToolInfoTabId } from '../tool-suite/tool-info-tabs.component';

import { TranslocoPipe } from '@jsverse/transloco';
interface MobileTabOption {
  id: ToolInfoTabId;
  labelKey: string;
}

const TOOL_PAGE_TABS: MobileTabOption[] = [
  { id: 'tool', labelKey: 'shell.nav.tool' },
  { id: 'about', labelKey: 'shell.nav.about' },
  { id: 'how-to-use', labelKey: 'shell.nav.howToUse' },
  { id: 'faq', labelKey: 'shell.nav.faq' },
  { id: 'related', labelKey: 'shell.nav.related' }
];

@Component({
  selector: 'ts-tool-shell',
  standalone: true,
  imports: [
    CommonModule,
    ToolLayoutComponent,
    ToolAdSlotComponent,
    ToolInfoTabsComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell
      [tool]="tool()"
      [config]="shellConfig()"
      [activeTab]="activeTab()"
      (tabChange)="onTabChange($event)"
    >
      <div class="ts-tool-page-frame" [class.is-full-height-landing]="fullHeightLanding()">
        <!-- Responsive inline tab strip for phone/tablet (hidden when info tabs are disabled or on desktop) -->
        @if (showInfoTabs() && (responsive.isPhone() || responsive.isTabletPortrait())) {
          <nav class="ts-mobile-tab-bar" role="tablist" [attr.aria-label]="i18n.t('shell.topbar.sectionsAria')">
            @for (tab of mobileTabs; track tab.id) {
              <button
                type="button"
                role="tab"
                class="ts-mobile-tab-btn"
                [class.is-active]="activeTab() === tab.id"
                [attr.aria-selected]="activeTab() === tab.id"
                (click)="onMobileTabSelect(tab.id)"
              >
                {{ i18n.t(tab.labelKey) }}
              </button>
            }
          </nav>
        }

        <div class="ts-page-rails-grid">
          <!-- Left Empty / Reserved Ad Sidebar -->
          <aside class="ts-page-ad-rail ts-ad-rail-left" [attr.aria-label]="'shell.tsToolShell.leftSidebarAdContainerAria' | transloco">
            <div class="ts-ad-rail-sticky">
              <ts-ad-slot placement="sidebar-left" size="skyscraper" />
            </div>
          </aside>

          <!-- Main Tool Column: Tool Card -> Optional Ad Below Card -> Optional Info Sections -->
          <div class="ts-page-center-col">
            @if (!useCompactTabPanel() || activeTab() === 'tool') {
              <div class="ts-page-tool-surface">
                <ng-content />
              </div>

              @if (showInfoTabs()) {
                <ts-ad-slot placement="below-card" size="leaderboard" />
              }
            }

            @if (showInfoTabs()) {
              <ts-tool-info-tabs
                [tool]="tool()"
                [activeTab]="activeTab()"
                [compactTabMode]="useCompactTabPanel()"
              />
            }
          </div>

          <!-- Right Empty / Reserved Ad Sidebar -->
          <aside class="ts-page-ad-rail ts-ad-rail-right" [attr.aria-label]="'shell.tsToolShell.rightSidebarAdContainerAria' | transloco">
            <div class="ts-ad-rail-sticky">
              <ts-ad-slot placement="sidebar-right" size="skyscraper" />
            </div>
          </aside>
        </div>
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-tool-page-frame {
      width: 100%;
      padding: 16px 12px 48px;
      box-sizing: border-box;
    }

    .ts-tool-page-frame.is-full-height-landing {
      height: 100%;
      min-height: 0;
      padding: 16px 12px 28px;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior-y: contain;
      scrollbar-gutter: stable;
    }

    .ts-tool-page-frame.is-full-height-landing > .ts-page-rails-grid {
      margin: auto;
      flex-shrink: 0;
    }

    .ts-page-rails-grid {
      display: grid;
      grid-template-columns: 168px minmax(0, 1fr) 168px;
      gap: 20px;
      align-items: start;
      width: 100%;
      max-width: 1360px;
      margin: 0 auto;
    }

    .ts-page-ad-rail {
      width: 168px;
      min-height: 1px;
    }

    .ts-ad-rail-sticky {
      position: sticky;
      top: 16px;
    }

    .ts-page-center-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
      max-width: 960px;
      margin: 0 auto;
      min-width: 0;
    }

    .ts-page-tool-surface {
      width: 100%;
      min-width: 0;
      animation: tsTabSurfaceEnter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes tsTabSurfaceEnter {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .ts-mobile-tab-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      scrollbar-width: none;
      padding: 4px 2px 12px;
      margin-bottom: 4px;
    }

    .ts-mobile-tab-bar::-webkit-scrollbar {
      display: none;
    }

    .ts-mobile-tab-btn {
      flex-shrink: 0;
      height: 32px;
      padding: 0 12px;
      border-radius: 999px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
      background: var(--ts-surface-raised, #FFFFFF);
      color: var(--text-2, #475569);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  color 180ms ease,
                  border-color 180ms ease,
                  transform 120ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .ts-mobile-tab-btn:active {
      transform: scale(0.96);
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-page-tool-surface {
        animation: none !important;
      }

      .ts-mobile-tab-btn {
        transition: none !important;
      }
    }

    :host-context([data-theme="dark"]) .ts-mobile-tab-btn,
    [data-theme="dark"] .ts-mobile-tab-btn {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #CBD5E1;
    }

    .ts-mobile-tab-btn.is-active {
      background: var(--tool-accent, var(--accent, #2563EB));
      border-color: var(--tool-accent, var(--accent, #2563EB));
      color: #FFFFFF;
    }

    @media (max-width: 1200px) {
      .ts-page-rails-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .ts-page-ad-rail {
        display: none;
      }
    }

    @media (max-width: 640px) {
      .ts-tool-page-frame {
        padding: 8px 8px 36px;
      }
    }
  `]
})
export class ToolShellComponent {
  readonly responsive = inject(ResponsiveService);
  readonly i18n = inject(ToolI18nService);

  readonly tool = input<ToolRegistryItem | null>(null);
  readonly config = input<ToolShellConfig>({});
  readonly showInfoTabs = input<boolean>(true);
  readonly fullHeightLanding = input<boolean>(false);
  readonly tabChange = output<ToolInfoTabId>();

  readonly mobileTabs = TOOL_PAGE_TABS;
  readonly activeTab = signal<ToolInfoTabId>('tool');

  readonly useCompactTabPanel = computed<boolean>(() => {
    return (this.responsive.isPhone() || this.responsive.isTabletPortrait()) && this.activeTab() !== 'tool';
  });

  // Use fullBleed inside ts-shell so ts-shell does not render a duplicate ts-tool-content block
  readonly shellConfig = computed<ToolShellConfig>(() => ({
    ...this.config(),
    layout: 'fullBleed',
    showDescriptionCard: false
  }));

  onTabChange(tabId: string): void {
    const normalized = this.normalizeTabId(tabId);
    this.activeTab.set(normalized);
    this.tabChange.emit(normalized);
  }

  onMobileTabSelect(tabId: ToolInfoTabId): void {
    this.activeTab.set(tabId);
    this.tabChange.emit(tabId);
  }

  private normalizeTabId(id: string): ToolInfoTabId {
    if (id === 'about' || id === 'how-to-use' || id === 'faq' || id === 'related') {
      return id;
    }
    return 'tool';
  }
}
