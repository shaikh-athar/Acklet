// client/apps/tool-docs/src/app/components/tool-doc-renderer/tool-doc-renderer.component.ts

import { Component, Input, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolDocSection } from '../../models/tool-doc.model';
import { ToolItem } from '../../models/content-management.model';
import { isSectionEmpty } from '../../utils/tool-doc-templates.util';
import { isValidHttpOrMediaUrl } from '../../utils/tool-doc-quality.util';
import { DocBlockRendererComponent } from '../doc-block-renderer/doc-block-renderer.component';
import { ToolSectionPreviewComponent } from '../tool-section-preview/tool-section-preview.component';

@Component({
  selector: 'app-tool-doc-renderer',
  standalone: true,
  imports: [CommonModule, DocBlockRendererComponent, ToolSectionPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article
      class="tdr-page"
      [class.tdr-page--compact]="viewportMode === 'mobile'"
      [class.tdr-page--tablet]="viewportMode === 'tablet'"
    >
      @if (showDraftBanner) {
        <div class="tdr-draft-banner" role="status">
          <span class="docs-badge" [ngClass]="tool.status === 'ACTIVE' ? 'docs-badge--published' : 'docs-badge--draft'">
            {{ tool.status === 'ACTIVE' ? (tool.hasUnpublishedChanges ? 'Published + Draft Edits' : 'Published') : (tool.status || 'Draft') }}
          </span>
          <span class="tdr-draft-banner__text">
            {{ bannerMessage || 'Live Preview — reflects your current editor changes before publishing.' }}
          </span>
        </div>
      }

      @if (safeUrl(tool.coverUrl); as coverSrc) {
        <div class="tdr-cover">
          <img [src]="coverSrc" [alt]="(tool.name || 'Tool') + ' cover banner'" class="tdr-cover__img" />
        </div>
      }

      <header class="tdr-hero">
        <div class="tdr-hero__top">
          <div class="tdr-hero__identity">
            <div class="tdr-hero__logo" aria-hidden="true">
              @if (safeUrl(tool.logoUrl); as logoSrc) {
                <img [src]="logoSrc" [alt]="tool.name" class="tdr-hero__logo-img" />
              } @else {
                <span>{{ (tool.name || 'T').charAt(0).toUpperCase() }}</span>
              }
            </div>
            <div class="tdr-hero__titles">
              <div class="tdr-hero__badges">
                @if (tool.categoryName || tool.categorySlug) {
                  <span class="docs-badge docs-badge--topic">{{ tool.categoryName || tool.categorySlug }}</span>
                }
                @if (tool.pricingType) {
                  <span class="docs-badge docs-badge--draft">{{ formatPricingLabel(tool.pricingType) }}</span>
                }
                @if (tool.isOpenSource) {
                  <span class="docs-badge docs-badge--published">Open Source</span>
                }
              </div>
              <h1 class="tdr-hero__title">{{ tool.name || 'Untitled Tool' }}</h1>
              @if (tool.developer) {
                <p class="tdr-hero__developer">By {{ tool.developer }}</p>
              }
            </div>
          </div>

          <div class="tdr-hero__actions">
            @if (safeUrl(tool.launchUrl); as launchHref) {
              <a
                [href]="launchHref"
                target="_blank"
                rel="noopener noreferrer"
                class="docs-button docs-button--primary docs-button--md"
              >
                <span>Launch Tool</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            }
            @if (safeUrl(tool.websiteUrl); as webHref) {
              <a
                [href]="webHref"
                target="_blank"
                rel="noopener noreferrer"
                class="docs-button docs-button--secondary docs-button--md"
              >
                <span>Official Website</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              </a>
            }
            @if (safeUrl(tool.githubUrl); as ghHref) {
              <a
                [href]="ghHref"
                target="_blank"
                rel="noopener noreferrer"
                class="docs-button docs-button--ghost docs-button--sm"
              >
                <span>Source Code</span>
              </a>
            }
          </div>
        </div>

        @if (tool.tagline) {
          <p class="tdr-hero__tagline">{{ tool.tagline }}</p>
        }
        @if (tool.description) {
          <p class="tdr-hero__description">{{ tool.description }}</p>
        }

        @if (tool.platforms && tool.platforms.length > 0) {
          <div class="tdr-platforms" aria-label="Supported platforms">
            <span class="tdr-platforms__label">Platforms:</span>
            @for (plat of tool.platforms; track plat) {
              <span class="tdr-platforms__chip">{{ plat }}</span>
            }
          </div>
        }
      </header>

      @if (renderableSections().length > 1) {
        <nav class="tdr-toc" aria-label="Documentation sections">
          @for (sec of renderableSections(); track sec.id) {
            <button
              type="button"
              class="tdr-toc__link"
              [class.tdr-toc__link--active]="activeSectionId() === sec.id"
              (click)="scrollToSection(sec.id, $event)"
            >
              {{ sec.title }}
            </button>
          }
        </nav>
      }

      @if (renderableSections().length === 0) {
        <div class="tdr-empty">
          <h3>Documentation preview will appear here</h3>
          <p>Add sections such as Overview, Key Features, Screenshots, or Pricing in the builder to populate your tool page.</p>
        </div>
      } @else {
        <div class="tdr-sections">
          @for (sec of renderableSections(); track sec.id) {
            @if (sec.type === 'custom' && sec.blocks && sec.blocks.length > 0) {
              <section class="tdr-section" [id]="'tdr-sec-' + sec.id" [attr.data-section-id]="sec.id">
                <header class="tdr-section__header">
                  <h2 class="tdr-section__title">{{ sec.title }}</h2>
                  @if (sec.subtitle) {
                    <p class="tdr-section__subtitle">{{ sec.subtitle }}</p>
                  }
                </header>
                <app-doc-block-renderer [blocks]="sec.blocks" />
              </section>
            } @else {
              <app-tool-section-preview [section]="sec" [toolName]="tool.name || 'Tool'" />
            }
          }
        </div>
      }
    </article>
  `
})
export class ToolDocRendererComponent {
  @Input({ required: true }) tool!: Partial<ToolItem>;
  @Input() sections: ToolDocSection[] = [];
  @Input() viewportMode: 'desktop' | 'tablet' | 'mobile' | 'full' = 'desktop';
  @Input() showDraftBanner = false;
  @Input() bannerMessage = '';

  readonly activeSectionId = signal<string | null>(null);

  renderableSections(): ToolDocSection[] {
    return (this.sections || []).filter(s => !isSectionEmpty(s));
  }

  safeUrl(raw?: string): string | null {
    if (!raw || !raw.trim() || !isValidHttpOrMediaUrl(raw)) return null;
    return raw.trim();
  }

  formatPricingLabel(pricing?: string): string {
    switch ((pricing || '').toUpperCase()) {
      case 'OPEN_SOURCE': return 'Open Source';
      case 'FREEMIUM': return 'Freemium';
      case 'SUBSCRIPTION': return 'Subscription';
      case 'PAID': return 'Paid';
      case 'CONTACT': return 'Custom Pricing';
      case 'CUSTOM': return 'Custom';
      default: return 'Free';
    }
  }

  scrollToSection(sectionId: string, event: Event): void {
    event.preventDefault();
    this.activeSectionId.set(sectionId);
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`tdr-sec-${sectionId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
