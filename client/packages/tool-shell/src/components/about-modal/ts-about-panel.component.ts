// packages/tool-shell/src/components/about-modal/ts-about-panel.component.ts
import { Component, ElementRef, input, output, HostListener, computed, effect, inject, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ToolRegistryItem,
  ToolFaq,
  buildWorkflowGraph,
  getAllTools,
  groupWorkflowTargetsByRole,
} from '@acklet/tool-registry';
import { getPortalUrl, getToolUrl } from '@acklet/shared';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { EcosystemSessionService } from '../../services/ecosystem-session.service';
import { EcosystemNavigationService } from '../../services/ecosystem-navigation.service';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsToolTileComponent } from '../primitive/ts-tool-tile.component';
import { TsFaqComponent } from '../primitive/ts-faq.component';
import { TsScrollAreaComponent } from '../primitive/ts-scroll-area.component';
import { TsHelpfulRatingRowComponent } from '../feedback/ts-helpful-rating-row.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-about-panel',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsToolTileComponent, TsFaqComponent, TsScrollAreaComponent, TsHelpfulRatingRowComponent, TranslocoPipe],
  template: `
    @if (isOpen() && tool()) {
      <div class="ts-about-modal-backdrop" (click)="close.emit()">
        <div 
          #panelContainer
          class="ts-about-panel-container" 
          (click)="$event.stopPropagation()"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.t('aboutPanel.aboutTool', { name: toolDisplayName() })"
        >
          <!-- Panel Header -->
          <div class="ts-about-panel-header">
            <div class="ts-about-panel-title-cluster">
              <span class="ts-about-panel-title">{{ i18n.t('aboutPanel.aboutTool', { name: toolDisplayName() }) }}</span>
            </div>
            <button 
              type="button" 
              class="ts-about-close-btn"
              (click)="close.emit()"
              [attr.aria-label]="i18n.t('shell.drawer.shortcutClose')"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </div>

          <!-- Panel Scrollable Body -->
          <div class="ts-about-panel-body">
            <ts-scroll-area>
              <div class="ts-about-panel-inner">
                
                <!-- Overview -->
                <section id="about" class="ts-about-section">
                  <h3 class="ts-section-heading">{{ i18n.t('aboutPanel.overview') }}</h3>
                  <p class="ts-about-summary">{{ summaryText() }}</p>
                </section>

                <!-- Key Features Checklist -->
                @if (featuresList().length > 0) {
                  <section class="ts-about-section">
                    <h3 class="ts-section-heading">{{ i18n.t('aboutPanel.keyFeatures') }}</h3>
                    <ul class="ts-features-grid">
                      @for (feat of featuresList(); track feat) {
                        <li class="ts-feature-item">
                          <ts-icon name="check" [size]="14" class="ts-feature-check" />
                          <span>{{ feat }}</span>
                        </li>
                      }
                    </ul>
                  </section>
                }

                <!-- How It Works (Numbered list) -->
                @if (howItWorksList().length > 0) {
                  <section id="how-to-use" class="ts-about-section">
                    <h3 class="ts-section-heading">{{ i18n.t('aboutPanel.howItWorks') }}</h3>
                    <ol class="ts-steps-list">
                      @for (step of howItWorksList(); track step; let idx = $index) {
                        <li class="ts-step-item">
                          <span class="ts-step-pill">{{ idx + 1 }}</span>
                          <span class="ts-step-text">{{ step }}</span>
                        </li>
                      }
                    </ol>
                    <ts-helpful-rating-row />
                  </section>
                }

                <!-- Frequently Asked Questions Accordion -->
                @if (faqList().length > 0) {
                  <section id="faq" class="ts-about-section">
                    <ts-faq [faqs]="faqList()" [title]="i18n.t('aboutPanel.faqHeading')" [multiple]="false" />
                    <ts-helpful-rating-row />
                  </section>
                }

                <!-- Related Workflow Tools (Grouped by Role) -->
                @if (relatedRoleGroups().length > 0) {
                  <section id="related" class="ts-about-section">
                    <h3 class="ts-section-heading">{{ i18n.t('aboutPanel.relatedTools') }}</h3>
                    <div class="ts-related-role-groups">
                      @for (group of relatedRoleGroups(); track group.role) {
                        <div class="ts-related-role-group">
                          <h4 class="ts-related-role-heading">{{ group.label }}</h4>
                          <div class="ts-related-drawer-list" role="list">
                            @for (relTool of group.tools; track relTool.slug) {
                              <a
                                [href]="getToolSubdomainUrl(relTool.slug)"
                                class="ts-related-drawer-item"
                                role="listitem"
                                (click)="onRelatedClick($event, relTool)"
                              >
                                <ts-tool-tile
                                  [toolId]="relTool.slug"
                                  [icon]="relTool.icon"
                                  [name]="i18n.resolveToolName(relTool)"
                                  [category]="relTool.category"
                                  [size]="32"
                                  variant="neutral"
                                />
                                <span class="ts-related-drawer-meta">
                                  <span class="ts-related-drawer-name">{{ i18n.resolveToolName(relTool) }}</span>
                                  <span class="ts-related-drawer-desc">{{ i18n.resolveToolText(relTool.slug, 'shortDescription', relTool.shortDescription) }}</span>
                                </span>
                                <ts-icon name="arrow-up-right" [size]="14" class="ts-related-drawer-arrow" />
                              </a>
                            }
                          </div>
                        </div>
                      }
                    </div>
                  </section>
                }

                <!-- Footer (Reference Style) -->
                <footer class="ts-panel-footer">
                  <div class="ts-footer-copyright">
                    © {{ currentYear }} Acklet. {{ i18n.t('shell.footer.animatedIconsBy') }} <a href="https://lordicon.com/" target="_blank" rel="noopener noreferrer" class="hover:underline opacity-80">{{ 'shell.tsAboutPanel.lordicon' | transloco }}</a>.
                  </div>
                  <div class="ts-footer-links">
                    <a [href]="portalUrl" class="ts-footer-link" target="_blank" rel="noopener noreferrer">Acklet</a>
                    <a [href]="portalUrl + '/privacy'" class="ts-footer-link" target="_blank" rel="noopener noreferrer">{{ i18n.t('shell.footer.privacy') }}</a>
                    <a [href]="portalUrl + '/terms'" class="ts-footer-link" target="_blank" rel="noopener noreferrer">{{ i18n.t('shell.footer.terms') }}</a>
                    <a [href]="portalUrl + '/contact'" class="ts-footer-link" target="_blank" rel="noopener noreferrer">{{ i18n.t('shell.footer.contact') }}</a>
                  </div>
                </footer>

              </div>
            </ts-scroll-area>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .ts-about-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(4px);
      z-index: var(--ts-z-overlay, 40);
      display: flex;
      justify-content: flex-end;
      animation: var(--ts-transition-opacity);
    }

    .ts-about-panel-container {
      width: 100%;
      max-width: 680px;
      height: 100%;
      background: var(--ts-surface-raised, #141416);
      -webkit-backdrop-filter: var(--ts-overlay-filter, none);
      backdrop-filter: var(--ts-overlay-filter, none);
      border-left: 1px solid var(--ts-overlay-border, var(--ts-border));
      box-shadow: var(--ts-overlay-shadow, var(--ts-shadow-overlay));
      display: flex;
      flex-direction: column;
      animation: tsSlideInRight var(--ts-dur-base) var(--ts-ease) both;
      overflow: hidden;
    }

    .ts-about-panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: var(--ts-topbar-height, 56px);
      padding: 0 var(--ts-space-6, 24px);
      border-bottom: 1px solid var(--ts-overlay-border, var(--ts-border));
      background: transparent;
      flex-shrink: 0;
    }

    .ts-about-panel-title {
      font-family: var(--ts-font-heading);
      font-size: var(--ts-text-lg, 20px);
      font-weight: 600;
      color: var(--ts-text);
      letter-spacing: var(--ts-tracking-tight);
    }

    .ts-about-close-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: var(--ts-radius-md, 12px);
      background: transparent;
      border: 1px solid transparent;
      color: var(--ts-text-muted);
      cursor: pointer;
      transition: var(--ts-transition-colors);
    }

    .ts-about-close-btn:hover {
      background: var(--ts-raised);
      color: var(--ts-text);
      border-color: var(--ts-border);
    }

    .ts-about-panel-body {
      flex: 1;
      overflow: hidden;
    }

    .ts-about-panel-inner {
      padding: var(--ts-space-6, 24px) var(--ts-space-6, 24px) var(--ts-space-12, 48px);
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-8, 32px);
    }

    .ts-about-section {
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-3, 12px);
    }

    .ts-section-heading {
      font-family: var(--ts-font-heading);
      font-size: var(--ts-text-lg, 20px);
      font-weight: 500;
      color: var(--ts-text);
      letter-spacing: var(--ts-tracking-tight);
    }

    .ts-about-summary {
      font-size: var(--ts-text-md, 16px);
      color: var(--ts-text-muted);
      line-height: 1.65;
      white-space: pre-line;
      max-width: 72ch;
    }

    .ts-features-grid {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      grid-template-columns: 1fr;
      gap: var(--ts-space-3, 12px);
    }

    @media (min-width: 600px) {
      .ts-features-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    .ts-feature-item {
      display: flex;
      align-items: flex-start;
      gap: var(--ts-space-2, 8px);
      font-size: var(--ts-text-sm, 13px);
      color: var(--ts-text);
      line-height: 1.4;
    }

    .ts-feature-check {
      color: var(--ts-text-muted);
      margin-top: 2px;
      flex-shrink: 0;
    }

    .ts-steps-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-3, 12px);
    }

    .ts-step-item {
      display: flex;
      align-items: flex-start;
      gap: var(--ts-space-3, 12px);
      font-size: var(--ts-text-sm, 13px);
      color: var(--ts-text);
      line-height: 1.5;
    }

    .ts-step-pill {
      width: 22px;
      height: 22px;
      border-radius: var(--ts-radius-full);
      background: var(--ts-raised);
      border: 1px solid var(--ts-border);
      color: var(--ts-text-muted);
      font-size: 11px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .ts-panel-footer {
      margin-top: var(--ts-space-4, 16px);
      padding-top: var(--ts-space-6, 24px);
      border-top: 1px solid var(--ts-border);
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-3, 12px);
      font-size: var(--ts-text-xs, 12px);
      color: var(--ts-text-subtle);
    }

    @media (min-width: 500px) {
      .ts-panel-footer {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }
    }

    .ts-footer-links {
      display: flex;
      align-items: center;
      gap: var(--ts-space-3, 12px);
    }

    .ts-footer-link {
      color: var(--ts-text-muted);
      text-decoration: none;
      transition: var(--ts-transition-colors);
    }

    .ts-footer-link:hover {
      color: var(--ts-text);
    }

    .ts-related-role-groups {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .ts-related-role-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .ts-related-role-heading {
      margin: 0;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ts-text-subtle);
    }

    .ts-related-drawer-list {
      display: grid;
      grid-template-columns: 1fr;
      gap: 8px;
    }

    .ts-related-drawer-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--ts-raised);
      border: 1px solid var(--ts-border);
      text-decoration: none;
      color: var(--ts-text);
      transition: border-color 150ms ease, background 150ms ease;
    }

    .ts-related-drawer-item:hover {
      border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.35));
    }

    .ts-related-drawer-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1;
    }

    .ts-related-drawer-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--ts-text);
    }

    .ts-related-drawer-desc {
      font-size: 12px;
      color: var(--ts-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-related-drawer-arrow {
      color: var(--ts-text-subtle);
      flex-shrink: 0;
    }
  `]
})
export class TsAboutPanelComponent {
  readonly i18n = inject(ToolI18nService);
  private readonly ecoSession = inject(EcosystemSessionService, { optional: true });
  private readonly ecoNav = inject(EcosystemNavigationService, { optional: true });
  private readonly panelContainer = viewChild<ElementRef<HTMLElement>>('panelContainer');

  readonly tool = input<ToolRegistryItem | null>(null);
  readonly isOpen = input<boolean>(false);
  readonly activeSection = input<string>('about');
  readonly close = output<void>();

  readonly portalUrl = getPortalUrl();
  readonly currentYear = new Date().getFullYear();

  constructor() {
    effect(() => {
      const open = this.isOpen();
      const target = this.activeSection();
      if (!open || typeof document === 'undefined') return;
      if (target !== 'how-to-use' && target !== 'faq' && target !== 'related') return;
      setTimeout(() => {
        const container = this.panelContainer()?.nativeElement;
        const sectionEl = container?.querySelector(`#${target}`) as HTMLElement | null;
        sectionEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });
  }

  readonly relatedRoleGroups = computed<
    readonly { role: 'source' | 'transform' | 'sink'; label: string; tools: ToolRegistryItem[] }[]
  >(() => {
    this.i18n.locale();
    const current = this.tool();
    if (!current) return [];

    const grouped = this.ecoSession
      ? this.ecoSession.getGroupedRelatedTools(current.slug)
      : groupWorkflowTargetsByRole(current.slug, buildWorkflowGraph(getAllTools()));

    const groups: Array<{ role: 'source' | 'transform' | 'sink'; label: string; tools: ToolRegistryItem[] }> = [];
    if (grouped.transform.length > 0) {
      groups.push({ role: 'transform', label: this.i18n.t('aboutPanel.roleTransform') || 'Transform', tools: grouped.transform });
    }
    if (grouped.sink.length > 0) {
      groups.push({ role: 'sink', label: this.i18n.t('aboutPanel.roleSink') || 'Sink', tools: grouped.sink });
    }
    if (grouped.source.length > 0) {
      groups.push({ role: 'source', label: this.i18n.t('aboutPanel.roleSource') || 'Source', tools: grouped.source });
    }
    return groups;
  });

  getToolSubdomainUrl(slug: string): string {
    return getToolUrl(slug);
  }

  onRelatedClick(event: Event, relTool: ToolRegistryItem): void {
    if (this.ecoNav?.hasSpaHost()) {
      event.preventDefault();
      this.close.emit();
      this.ecoNav.navigateToTool(relTool.slug, this.getToolSubdomainUrl(relTool.slug));
    }
  }

  readonly toolDisplayName = computed(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return '';
    return this.i18n.resolveToolName(t);
  });

  readonly summaryText = computed(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return '';
    return this.i18n.resolveToolText(t.slug, 'description', t.description || t.shortDescription || '');
  });

  readonly featuresList = computed<readonly string[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    return this.i18n.resolveToolArray<string>(t.slug, 'features', t.features || []);
  });

  readonly howItWorksList = computed<readonly string[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    return this.i18n.resolveToolArray<string>(t.slug, 'howTo', t.howItWorks || t.howTo || []);
  });

  readonly faqList = computed<ToolFaq[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    return [...this.i18n.resolveToolArray<ToolFaq>(t.slug, 'faqs', t.faqs || [])];
  });

  @HostListener('window:keydown.escape')
  handleEscape(): void {
    if (this.isOpen()) {
      this.close.emit();
    }
  }
}
