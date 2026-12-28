// packages/tool-shell/src/components/tool-suite/tool-info-tabs.component.ts
import { Component, ChangeDetectionStrategy, computed, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ToolFaq,
  ToolRegistryItem,
  buildWorkflowGraph,
  getAllTools,
  groupWorkflowTargetsByRole,
} from '@acklet/tool-registry';
import { getToolUrl } from '@acklet/shared';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { EcosystemSessionService } from '../../services/ecosystem-session.service';
import { EcosystemNavigationService } from '../../services/ecosystem-navigation.service';
import { HlmBadgeImports } from '../../helm/badge';
import { HlmItemImports } from '../../helm/item';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsFaqComponent } from '../primitive/ts-faq.component';
import { ToolAdSlotComponent } from '../ad-slot/tool-ad-slot.component';
import { TsHelpfulRatingRowComponent } from '../feedback/ts-helpful-rating-row.component';

export type ToolInfoTabId = 'tool' | 'about' | 'how-to-use' | 'faq' | 'related';

@Component({
  selector: 'ts-tool-info-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    HlmBadgeImports,
    HlmItemImports,
    TsIconComponent,
    TsFaqComponent,
    ToolAdSlotComponent,
    TsHelpfulRatingRowComponent
  ],
  template: `
    @if (tool(); as currentTool) {
      <div class="ts-info-tabs-root">
        <!-- 1. About & Features Section (with ad slots between paragraphs/sections) -->
        @if (showSection('about') && (aboutParagraphs().length > 0 || featuresList().length > 0)) {
          <section
            id="about"
            class="ts-info-section"
            [class.is-highlighted]="activeTab() === 'about'"
            [attr.aria-label]="i18n.t('aboutPanel.aboutTool', { name: toolDisplayName() })"
          >
            <h2 class="ts-info-title">{{ i18n.t('aboutPanel.aboutTool', { name: toolDisplayName() }) }}</h2>

            @if (aboutParagraphs().length > 0) {
              <div class="ts-about-paragraphs">
                @for (paragraph of aboutParagraphs(); track paragraph; let idx = $index) {
                  <p class="ts-about-paragraph">{{ paragraph }}</p>
                  @if (idx === 0 && aboutParagraphs().length > 1) {
                    <ts-ad-slot placement="in-content-1" size="responsive" />
                  }
                }
              </div>
            }

            @if (featuresList().length > 0) {
              <div class="ts-features-block">
                <h3 class="ts-info-subtitle">{{ i18n.t('aboutPanel.keyFeatures') }}</h3>
                <div class="ts-feature-chips-wrap" [attr.aria-label]="i18n.t('aboutPanel.keyFeatures')">
                  @for (feature of featuresList(); track feature) {
                    <span hlmBadge variant="secondary" class="ts-feature-chip">
                      <ts-icon name="check" [size]="12" class="ts-chip-icon" />
                      <span>{{ feature }}</span>
                    </span>
                  }
                </div>
              </div>
            }
          </section>
        }

        @if (aboutParagraphs().length <= 1 && !compactTabMode()) {
          <ts-ad-slot placement="in-content-1" size="responsive" />
        }

        <!-- 2. How To Use Section -->
        @if (showSection('how-to-use') && howToSteps().length > 0) {
          <section
            id="how-to-use"
            class="ts-info-section"
            [class.is-highlighted]="activeTab() === 'how-to-use'"
            [attr.aria-label]="i18n.t('aboutPanel.howToUse')"
          >
            <h2 class="ts-info-title">{{ i18n.t('aboutPanel.howToUse') }}</h2>
            <ol class="ts-steps-list">
              @for (step of howToSteps(); track step; let idx = $index) {
                <li class="ts-step-card">
                  <span class="ts-step-index" aria-hidden="true">{{ idx + 1 }}</span>
                  <span class="ts-step-text">{{ step }}</span>
                </li>
              }
            </ol>
            <ts-helpful-rating-row />
          </section>
        }

        @if (!compactTabMode()) {
          <ts-ad-slot placement="in-content-2" size="responsive" />
        }

        <!-- 3. FAQ Section -->
        @if (showSection('faq') && faqList().length > 0) {
          <section
            id="faq"
            class="ts-info-section"
            [class.is-highlighted]="activeTab() === 'faq'"
            [attr.aria-label]="i18n.t('aboutPanel.faqHeading')"
          >
            <ts-faq
              [faqs]="faqList()"
              [title]="i18n.t('aboutPanel.faqHeading')"
              [multiple]="false"
            />
            <ts-helpful-rating-row />
          </section>
        }

        <!-- 4. Related / Suggested Tools Section (Grouped by Workflow Role) -->
        @if (showSection('related') && relatedRoleGroups().length > 0) {
          <section
            id="related"
            class="ts-info-section"
            [class.is-highlighted]="activeTab() === 'related'"
            [attr.aria-label]="i18n.t('aboutPanel.relatedTools')"
          >
            <h2 class="ts-info-title">{{ i18n.t('aboutPanel.relatedTools') }}</h2>
            <div class="ts-related-role-groups">
              @for (group of relatedRoleGroups(); track group.role) {
                <div class="ts-related-role-group">
                  <h3 class="ts-related-role-heading">{{ group.label }}</h3>
                  <div class="ts-related-grid" role="list">
                    @for (relTool of group.tools; track relTool.slug) {
                      <a
                        [href]="buildToolUrl(relTool.slug)"
                        class="ts-related-link"
                        role="listitem"
                        [attr.aria-label]="i18n.resolveToolName(relTool)"
                        (click)="onRelatedClick($event, relTool)"
                      >
                        <hlm-item variant="outline" class="ts-related-item-card">
                          <hlm-item-media>
                            <ts-icon [name]="relTool.icon" [size]="22" class="ts-related-icon" />
                          </hlm-item-media>
                          <hlm-item-content>
                            <span class="ts-related-title">{{ i18n.resolveToolName(relTool) }}</span>
                            <p class="ts-related-desc">{{ i18n.resolveToolText(relTool.slug, 'shortDescription', relTool.shortDescription) }}</p>
                          </hlm-item-content>
                          <hlm-item-actions>
                            <ts-icon name="arrow-up-right" [size]="16" class="ts-related-arrow" />
                          </hlm-item-actions>
                        </hlm-item>
                      </a>
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        }
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-info-tabs-root {
      display: flex;
      flex-direction: column;
      gap: 28px;
      width: 100%;
      margin-top: 8px;
    }

    .ts-info-section {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 20px 24px;
      border-radius: var(--ts-radius-card, 20px);
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      scroll-margin-top: 20px;
      transition: border-color 180ms ease, box-shadow 220ms ease;
      animation: tsInfoTabEnter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .ts-info-section.is-highlighted {
      border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.28));
      box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
    }

    @keyframes tsInfoTabEnter {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-info-section {
        animation: none !important;
        transition: border-color 80ms linear !important;
      }
    }

    :host-context([data-theme="dark"]) .ts-info-section,
    [data-theme="dark"] .ts-info-section {
      background: #141416;
      border-color: rgba(255, 255, 255, 0.08);
    }

    .ts-info-title {
      font-family: var(--font-heading, "Scoutie Sans", sans-serif);
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--text, #0F172A);
      margin: 0;
    }

    .ts-info-subtitle {
      font-size: 14px;
      font-weight: 600;
      color: var(--text, #0F172A);
      margin: 4px 0 10px;
    }

    :host-context([data-theme="dark"]) .ts-info-title,
    :host-context([data-theme="dark"]) .ts-info-subtitle,
    [data-theme="dark"] .ts-info-title,
    [data-theme="dark"] .ts-info-subtitle {
      color: #F8FAFC;
    }

    .ts-about-paragraphs {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .ts-about-paragraph {
      font-size: 14.5px;
      line-height: 1.65;
      color: var(--text-2, #475569);
      margin: 0;
    }

    :host-context([data-theme="dark"]) .ts-about-paragraph,
    [data-theme="dark"] .ts-about-paragraph {
      color: #CBD5E1;
    }

    .ts-feature-chips-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .ts-feature-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      font-size: 13px;
    }

    .ts-chip-icon {
      color: var(--tool-accent, var(--accent, #2563EB));
    }

    .ts-steps-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .ts-step-card {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px;
      border-radius: var(--ts-radius-inner, 14px);
      background: var(--ts-surface-inset, #F8FAFC);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.06));
    }

    :host-context([data-theme="dark"]) .ts-step-card,
    [data-theme="dark"] .ts-step-card {
      background: #1A1B1E;
      border-color: rgba(255, 255, 255, 0.06);
    }

    .ts-step-index {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 700;
      background: var(--tool-accent, var(--accent, #2563EB));
      color: var(--tool-accent-contrast, #FFFFFF);
      flex-shrink: 0;
    }

    .ts-step-text {
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-2, #334155);
    }

    :host-context([data-theme="dark"]) .ts-step-text,
    [data-theme="dark"] .ts-step-text {
      color: #CBD5E1;
    }

    .ts-related-role-groups {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .ts-related-role-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .ts-related-role-heading {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-3, #6B7280);
      margin: 0;
    }

    .ts-related-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }

    .ts-related-link {
      text-decoration: none;
      color: inherit;
      display: block;
    }

    .ts-related-item-card {
      height: 100%;
      transition: border-color 150ms ease, transform 150ms ease;
    }

    .ts-related-link:hover .ts-related-item-card {
      border-color: var(--tool-accent, var(--accent, #2563EB));
      transform: translateY(-1px);
    }

    .ts-related-icon {
      color: var(--tool-accent, var(--accent, #2563EB));
    }

    .ts-related-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--text, #0F172A);
    }

    .ts-related-desc {
      font-size: 12.5px;
      color: var(--text-2, #64748B);
      margin: 2px 0 0;
      line-height: 1.4;
    }

    :host-context([data-theme="dark"]) .ts-related-title,
    [data-theme="dark"] .ts-related-title {
      color: #F8FAFC;
    }

    :host-context([data-theme="dark"]) .ts-related-desc,
    [data-theme="dark"] .ts-related-desc {
      color: #94A3B8;
    }

    .ts-related-arrow {
      color: var(--text-3, #94A3B8);
    }

    @media (max-width: 640px) {
      .ts-info-section {
        padding: 16px;
        border-radius: 16px;
      }
    }
  `]
})
export class ToolInfoTabsComponent {
  readonly i18n = inject(ToolI18nService);
  private readonly ecoSession = inject(EcosystemSessionService, { optional: true });
  private readonly ecoNav = inject(EcosystemNavigationService, { optional: true });
  readonly tool = input<ToolRegistryItem | null>(null);
  readonly activeTab = input<ToolInfoTabId>('tool');
  readonly compactTabMode = input<boolean>(false);

  readonly toolDisplayName = computed(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return '';
    return this.i18n.resolveToolName(t);
  });

  readonly aboutParagraphs = computed<string[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    const source = this.i18n.resolveToolText(
      t.slug,
      'about',
      t.about || t.description || t.shortDescription || ''
    );
    return source
      .split(/\n{2,}/)
      .map(part => part.trim())
      .filter(Boolean);
  });

  readonly featuresList = computed<readonly string[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    return this.i18n.resolveToolArray<string>(t.slug, 'features', t.features || []);
  });

  readonly howToSteps = computed<readonly string[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    return this.i18n.resolveToolArray<string>(
      t.slug,
      'howTo',
      t.howTo?.length ? t.howTo : (t.howItWorks || [])
    );
  });

  readonly faqList = computed<ToolFaq[]>(() => {
    this.i18n.locale();
    const t = this.tool();
    if (!t) return [];
    return [...this.i18n.resolveToolArray<ToolFaq>(t.slug, 'faqs', t.faqs || [])];
  });

  readonly relatedRoleGroups = computed<
    readonly { role: 'source' | 'transform' | 'sink'; label: string; tools: ToolRegistryItem[] }[]
  >(() => {
    this.i18n.locale();
    const current = this.tool();
    if (!current) return [];

    const grouped = this.ecoSession
      ? this.ecoSession.getGroupedRelatedTools(current.slug)
      : groupWorkflowTargetsByRole(current.slug, buildWorkflowGraph(getAllTools()));

    const out: Array<{ role: 'source' | 'transform' | 'sink'; label: string; tools: ToolRegistryItem[] }> = [];
    if (grouped.transform.length > 0) {
      out.push({ role: 'transform', label: this.i18n.t('aboutPanel.roleTransform') || 'Transform', tools: grouped.transform });
    }
    if (grouped.sink.length > 0) {
      out.push({ role: 'sink', label: this.i18n.t('aboutPanel.roleSink') || 'Sink', tools: grouped.sink });
    }
    if (grouped.source.length > 0) {
      out.push({ role: 'source', label: this.i18n.t('aboutPanel.roleSource') || 'Source', tools: grouped.source });
    }
    return out;
  });

  readonly relatedTools = computed<ToolRegistryItem[]>(() => {
    return this.relatedRoleGroups().flatMap((g) => g.tools);
  });

  onRelatedClick(event: Event, relTool: ToolRegistryItem): void {
    if (this.ecoNav?.hasSpaHost()) {
      event.preventDefault();
      this.ecoNav.navigateToTool(relTool.slug, this.buildToolUrl(relTool.slug));
    }
  }

  showSection(sectionId: Exclude<ToolInfoTabId, 'tool'>): boolean {
    if (!this.compactTabMode()) return true;
    return this.activeTab() === sectionId;
  }

  buildToolUrl(slug: string): string {
    return getToolUrl(slug);
  }
}
