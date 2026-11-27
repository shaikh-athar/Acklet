// client/apps/tool-docs/src/app/components/tool-section-preview/tool-section-preview.component.ts

import { Component, Input, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { ToolDocSection, ToolScreenshotItem } from '../../models/tool-doc.model';
import { highlightCodeHtml } from '../../utils/syntax-highlight.util';
import { extractHostLabel, isLocalhostWebUrl, isValidHttpOrMediaUrl } from '../../utils/tool-doc-quality.util';
import { TdbLucideIconComponent, TdbLucideIconName, resolveToolFeatureIcon } from '../tdb-lucide-icon/tdb-lucide-icon.component';

@Component({
  selector: 'app-tool-section-preview',
  standalone: true,
  imports: [CommonModule, TdbLucideIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tdr-section" [id]="'tdr-sec-' + section.id" [attr.data-section-id]="section.id">
      <header class="tdr-section__header">
        <h2 class="tdr-section__title">{{ section.title }}</h2>
        @if (section.subtitle) {
          <p class="tdr-section__subtitle">{{ section.subtitle }}</p>
        }
      </header>

      <!-- 1. OVERVIEW -->
      @if (section.type === 'overview') {
        <div class="tdr-prose">
          @for (para of splitParagraphs(section.body); track $index) {
            <p>{{ para }}</p>
          }
          @if (section.audience?.trim()) {
            <div class="tdr-audience-note">
              <strong>Best suited for:</strong> {{ section.audience }}
            </div>
          }
          @if (safeUrl(section.overviewMediaUrl); as mediaSrc) {
            <figure class="tdr-inline-media">
              @if (section.overviewMediaType === 'video') {
                <video class="tdr-video__native" controls [src]="mediaSrc"></video>
              } @else {
                <button
                  type="button"
                  class="tdr-shot__btn"
                  (click)="lightboxShot.set({ id: section.id + '-media', url: mediaSrc, alt: section.overviewMediaAlt || section.title, caption: section.overviewMediaCaption })"
                  aria-label="Expand overview visual"
                >
                  <img [src]="mediaSrc" [alt]="section.overviewMediaAlt || section.overviewMediaCaption || section.title" class="tdr-shot__img" loading="lazy" />
                </button>
              }
              @if (section.overviewMediaCaption) {
                <figcaption class="tdr-shot__caption">{{ section.overviewMediaCaption }}</figcaption>
              }
            </figure>
          }
        </div>
      }

      <!-- 2. KEY FEATURES -->
      @else if (section.type === 'features') {
        <div class="tdr-features" [class.tdr-features--list]="section.featureLayout === 'list'">
          @for (feat of nonEmptyFeatures(section); track feat.id) {
            <div class="tdr-feature-card">
              <div class="tdr-feature-card__icon" aria-hidden="true">
                <tdb-icon [name]="resolveFeatureIcon(feat.icon)" [size]="16" />
              </div>
              <div class="tdr-feature-card__content">
                <h3 class="tdr-feature-card__title">{{ feat.title || 'Feature' }}</h3>
                @if (feat.description) {
                  <p class="tdr-feature-card__desc">{{ feat.description }}</p>
                }
              </div>
            </div>
          }
        </div>
      }

      <!-- 3. USE CASES -->
      @else if (section.type === 'use_cases') {
        <div class="tdr-usecases">
          @for (uc of nonEmptyUseCases(section); track uc.id) {
            <div class="tdr-usecase-card">
              @if (uc.audience) {
                <span class="tdr-usecase-card__role">{{ uc.audience }}</span>
              }
              <h3 class="tdr-usecase-card__title">{{ uc.title || 'Workflow' }}</h3>
              @if (uc.description) {
                <p class="tdr-usecase-card__desc">{{ uc.description }}</p>
              }
              @if (safeUrl(uc.imageUrl); as ucImg) {
                <button
                  type="button"
                  class="tdr-shot__btn tdr-usecase-card__media"
                  (click)="lightboxShot.set({ id: uc.id, url: ucImg, alt: uc.title || 'Use case visual' })"
                  aria-label="Expand use case screenshot"
                >
                  <img [src]="ucImg" [alt]="uc.title || 'Use case screenshot'" class="tdr-shot__img" loading="lazy" />
                </button>
              }
              @if (safeUrl(uc.resourceUrl); as ucHref) {
                <a [href]="ucHref" target="_blank" rel="noopener noreferrer" class="tdr-alt-card__link">
                  <span>{{ uc.resourceLabel || 'View example resource' }}</span>
                  <tdb-icon name="arrow-up-right" [size]="13" />
                </a>
              }
            </div>
          }
        </div>
      }

      <!-- 4. SCREENSHOTS & GALLERY -->
      @else if (section.type === 'screenshots') {
        <div
          class="tdr-gallery"
          [class.tdr-gallery--strip]="section.galleryLayout === 'strip'"
          [class.tdr-gallery--stack]="section.galleryLayout === 'stack'"
        >
          @for (shot of nonEmptyScreenshots(section); track shot.id) {
            @if (safeUrl(shot.previewUrl || shot.url); as shotSrc) {
              <figure class="tdr-shot">
                @if (shot.sourceKind === 'webpage' && !shot.previewUrl) {
                  @if (isLocalhostWebUrl(shot.url) && safeWebIframeUrl(shot.url); as localFrameSrc) {
                    <div class="tdr-shot__webframe-box">
                      <iframe
                        [src]="localFrameSrc"
                        sandbox="allow-scripts allow-same-origin allow-forms"
                        loading="lazy"
                        class="tdr-shot__webframe"
                        [title]="shot.alt || shot.siteTitle || shot.url"
                      ></iframe>
                      <a [href]="shot.url" target="_blank" rel="noopener noreferrer" class="tdr-shot__open-pill">
                        <span>{{ extractHostLabel(shot.url) }}</span>
                        <tdb-icon name="arrow-up-right" [size]="12" />
                      </a>
                    </div>
                  } @else {
                    <a [href]="safeUrl(shot.url)" target="_blank" rel="noopener noreferrer" class="tdr-shot__webcard">
                      <tdb-icon name="globe" [size]="18" />
                      <div class="tdr-shot__webcard-copy">
                        <strong>{{ shot.siteTitle || shot.alt || extractHostLabel(shot.url) }}</strong>
                        <span>{{ shot.url }}</span>
                      </div>
                      <tdb-icon name="arrow-up-right" [size]="14" />
                    </a>
                  }
                } @else {
                  <button type="button" class="tdr-shot__btn" (click)="lightboxShot.set(shot)" aria-label="Expand screenshot">
                    <img
                      [src]="safeUrl(shot.previewUrl || shot.url)"
                      [alt]="shot.alt || shot.caption || shot.siteTitle || toolName"
                      class="tdr-shot__img"
                      loading="lazy"
                      (error)="onPreviewImgError(shot)"
                    />
                  </button>
                }
                @if (shot.caption) {
                  <figcaption class="tdr-shot__caption">{{ shot.caption }}</figcaption>
                }
              </figure>
            }
          }
        </div>
      }

      <!-- 5. VIDEO DEMO -->
      @else if (section.type === 'video_demo') {
        <div class="tdr-video">
          @if (section.videoTitle) {
            <h3 class="tdr-video__title">{{ section.videoTitle }}</h3>
          }
          @if (section.videoDescription) {
            <p class="tdr-video__desc">{{ section.videoDescription }}</p>
          }
          @if (getVideoEmbed(section.videoUrl); as embed) {
            @if (embed.kind === 'iframe') {
              <div class="tdr-video__frame-wrap">
                <iframe
                  [src]="embed.safeUrl"
                  class="tdr-video__iframe"
                  [title]="section.videoTitle || (toolName + ' demo video')"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowfullscreen
                ></iframe>
              </div>
            } @else {
              <video class="tdr-video__native" controls [src]="embed.safeUrl" [poster]="safeUrl(section.videoPosterUrl) || null"></video>
            }
          }
        </div>
      }

      <!-- 6. GETTING STARTED -->
      @else if (section.type === 'getting_started') {
        <ol class="tdr-steps">
          @for (step of nonEmptySteps(section); track step.id; let idx = $index) {
            <li class="tdr-step">
              <span class="tdr-step__num">{{ idx + 1 }}</span>
              <div class="tdr-step__body">
                <h3 class="tdr-step__title">{{ step.title || ('Step ' + (idx + 1)) }}</h3>
                @if (step.description) {
                  <p class="tdr-step__desc">{{ step.description }}</p>
                }
                @if (safeUrl(step.imageUrl); as stepImg) {
                  <button
                    type="button"
                    class="tdr-shot__btn tdr-step__media"
                    (click)="lightboxShot.set({ id: step.id + '-img', url: stepImg, alt: step.imageAlt || step.title || 'Step illustration' })"
                    aria-label="Expand step visual"
                  >
                    <img [src]="stepImg" [alt]="step.imageAlt || step.title || 'Step visual'" class="tdr-shot__img" loading="lazy" />
                  </button>
                }
                @if (step.code?.trim()) {
                  <div class="docs-block__code-box tdr-step__code">
                    <div class="docs-block__code-header">
                      <span class="docs-block__code-lang">{{ step.codeLanguage || 'bash' }}</span>
                      <button
                        type="button"
                        class="docs-block__code-copy"
                        (click)="copySnippet(step.code!, step.id)"
                        aria-label="Copy snippet"
                      >
                        <tdb-icon [name]="copiedSnippetId() === step.id ? 'check' : 'copy'" [size]="13" />
                        <span>{{ copiedSnippetId() === step.id ? 'Copied' : 'Copy' }}</span>
                      </button>
                    </div>
                    <pre class="docs-block__code-content"><code [innerHTML]="formatStepCode(step.code!, step.codeLanguage)"></code></pre>
                  </div>
                }
              </div>
            </li>
          }
        </ol>
      }

      <!-- 7. ADVANTAGES -->
      @else if (section.type === 'advantages') {
        <ul class="tdr-advantages">
          @for (bullet of nonEmptyStrings(section.bullets); track $index) {
            <li class="tdr-advantages__item">
              <span class="tdr-advantages__check" aria-hidden="true">
                <tdb-icon name="check" [size]="15" />
              </span>
              <span>{{ bullet }}</span>
            </li>
          }
        </ul>
      }

      <!-- 8. LIMITATIONS -->
      @else if (section.type === 'limitations') {
        <div class="tdr-limitations">
          @for (lim of nonEmptyLimitations(section); track lim.id) {
            <div class="tdr-limitation-card">
              <div class="tdr-limitation-card__head">
                <h3 class="tdr-limitation-card__title">{{ lim.title || 'Limitation' }}</h3>
                @if (lim.category) {
                  <span class="docs-badge docs-badge--draft">{{ lim.category }}</span>
                }
              </div>
              @if (lim.explanation) {
                <p class="tdr-limitation-card__desc">{{ lim.explanation }}</p>
              }
            </div>
          }
        </div>
      }

      <!-- 9. PRICING CARDS -->
      @else if (section.type === 'pricing') {
        <div class="tdr-pricing-grid">
          @for (plan of nonEmptyPlans(section); track plan.id) {
            <div class="tdr-pricing-card" [class.tdr-pricing-card--recommended]="plan.recommended">
              <div class="tdr-pricing-card__head">
                <h3 class="tdr-pricing-card__name">{{ plan.name || 'Plan' }}</h3>
                @if (plan.recommended) {
                  <span class="docs-badge docs-badge--published">Recommended</span>
                }
              </div>
              <div class="tdr-pricing-card__price">
                @if (plan.pricingMode === 'free') {
                  <span>Free</span>
                } @else if (plan.pricingMode === 'contact') {
                  <span class="tdr-pricing-card__price-muted">Contact for pricing</span>
                } @else if (plan.pricingMode === 'unspecified') {
                  <span class="tdr-pricing-card__price-muted">Not specified</span>
                } @else {
                  <span>{{ plan.priceLabel || 'Not specified' }}</span>
                  @if (plan.billingPeriod) {
                    <span class="tdr-pricing-card__period">/ {{ plan.billingPeriod }}</span>
                  }
                }
              </div>
              @if (plan.description) {
                <p class="tdr-pricing-card__desc">{{ plan.description }}</p>
              }
              @if (nonEmptyStrings(plan.features).length > 0) {
                <ul class="tdr-pricing-card__features">
                  @for (pf of nonEmptyStrings(plan.features); track $index) {
                    <li>
                      <tdb-icon name="check" [size]="13" />
                      <span>{{ pf }}</span>
                    </li>
                  }
                </ul>
              }
            </div>
          }
        </div>
      }

      <!-- 10. PROS & CONS -->
      @else if (section.type === 'pros_cons') {
        <div class="tdr-pros-cons">
          <div class="tdr-pros-cons__col tdr-pros-cons__col--pros">
            <h3 class="tdr-pros-cons__heading">Strengths (Pros)</h3>
            <ul>
              @for (pro of nonEmptyStrings(section.pros); track $index) {
                <li>
                  <span class="tdr-pros-cons__marker" aria-hidden="true"><tdb-icon name="plus" [size]="13" /></span>
                  <span>{{ pro }}</span>
                </li>
              }
            </ul>
          </div>
          <div class="tdr-pros-cons__col tdr-pros-cons__col--cons">
            <h3 class="tdr-pros-cons__heading">Trade-offs (Cons)</h3>
            <ul>
              @for (con of nonEmptyStrings(section.cons); track $index) {
                <li>
                  <span class="tdr-pros-cons__marker" aria-hidden="true"><tdb-icon name="minus" [size]="13" /></span>
                  <span>{{ con }}</span>
                </li>
              }
            </ul>
          </div>
        </div>
      }

      <!-- 11. ALTERNATIVES -->
      @else if (section.type === 'alternatives') {
        <div class="tdr-alternatives">
          @for (alt of nonEmptyAlternatives(section); track alt.id) {
            <div class="tdr-alt-card">
              <div class="tdr-alt-card__top">
                <h3 class="tdr-alt-card__name">{{ alt.name }}</h3>
                @if (alt.pricingLabel) {
                  <span class="docs-badge docs-badge--topic">{{ alt.pricingLabel }}</span>
                }
              </div>
              @if (alt.description) {
                <p class="tdr-alt-card__desc">{{ alt.description }}</p>
              }
              @if (safeUrl(alt.url); as altHref) {
                <a [href]="altHref" target="_blank" rel="noopener noreferrer" class="tdr-alt-card__link">
                  <span>Explore {{ alt.name }}</span>
                  <tdb-icon name="arrow-up-right" [size]="13" />
                </a>
              }
            </div>
          }
        </div>
      }

      <!-- 12. COMPARISON TABLE -->
      @else if (section.type === 'comparison_table') {
        <div class="docs-block__table-wrapper">
          <table class="docs-block__table tdr-compare-table">
            <thead>
              <tr>
                <th>Criteria</th>
                @for (col of (section.comparisonColumns || []); track $index) {
                  <th>{{ col || ('Column ' + ($index + 1)) }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (row of (section.comparisonRows || []); track row.id) {
                @if (row.attribute.trim() || row.values.some(v => v.trim())) {
                  <tr>
                    <td class="tdr-compare-table__attr">{{ row.attribute || 'Attribute' }}</td>
                    @for (col of (section.comparisonColumns || []); track $index; let colIdx = $index) {
                      <td [class.tdr-compare-table__empty]="!(row.values[colIdx] || '').trim()">
                        {{ (row.values[colIdx] || '').trim() || 'Not specified' }}
                      </td>
                    }
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      }

      <!-- 13. FAQ ACCORDION -->
      @else if (section.type === 'faq') {
        <div class="tdr-faq-list">
          @for (item of nonEmptyFaqs(section); track item.id; let idx = $index) {
            <div class="tdr-faq-item" [class.tdr-faq-item--open]="isFaqOpen(section.id, item.id, idx)">
              <button
                type="button"
                class="tdr-faq-item__trigger"
                [attr.aria-expanded]="isFaqOpen(section.id, item.id, idx)"
                (click)="toggleFaq(section.id, item.id, idx)"
              >
                <span>{{ item.question }}</span>
                <span class="tdr-faq-item__chevron" aria-hidden="true">
                  <tdb-icon [name]="isFaqOpen(section.id, item.id, idx) ? 'minus' : 'plus'" [size]="15" />
                </span>
              </button>
              @if (isFaqOpen(section.id, item.id, idx)) {
                <div class="tdr-faq-item__answer">
                  <p>{{ item.answer }}</p>
                </div>
              }
            </div>
          }
        </div>
      }

      <!-- 14. CALL TO ACTION BANNER -->
      @else if (section.type === 'cta') {
        <div class="tdr-cta">
          <div class="tdr-cta__copy">
            <h3 class="tdr-cta__headline">{{ section.ctaHeadline || ('Try ' + (toolName || 'this tool')) }}</h3>
            @if (section.ctaDescription) {
              <p class="tdr-cta__desc">{{ section.ctaDescription }}</p>
            }
          </div>
          <div class="tdr-cta__actions">
            @if (safeUrl(section.ctaPrimaryUrl); as primaryHref) {
              <a
                [href]="primaryHref"
                target="_blank"
                rel="noopener noreferrer"
                class="docs-button docs-button--md"
                [class.docs-button--primary]="!section.ctaPrimaryStyle || section.ctaPrimaryStyle === 'primary'"
                [class.docs-button--secondary]="section.ctaPrimaryStyle === 'secondary'"
                [class.docs-button--ghost]="section.ctaPrimaryStyle === 'outline'"
              >
                <span>{{ section.ctaPrimaryLabel || 'Visit Website' }}</span>
                <tdb-icon name="arrow-up-right" [size]="14" />
              </a>
            }
            @if (safeUrl(section.ctaSecondaryUrl); as secondaryHref) {
              <a
                [href]="secondaryHref"
                target="_blank"
                rel="noopener noreferrer"
                class="docs-button docs-button--secondary docs-button--md"
              >
                {{ section.ctaSecondaryLabel || 'Launch Tool' }}
              </a>
            }
          </div>
        </div>
      }

      <!-- Screenshot Lightbox -->
      @if (lightboxShot(); as activeShot) {
        <div class="docs-dialog" (click)="lightboxShot.set(null)">
          <div class="docs-dialog__backdrop"></div>
          <div class="docs-dialog__content tdr-lightbox" (click)="$event.stopPropagation()">
            <img [src]="safeUrl(activeShot.previewUrl || activeShot.url)" [alt]="activeShot.alt || activeShot.caption || toolName" class="tdr-lightbox__img" />
            @if (activeShot.caption) {
              <p class="tdr-lightbox__caption">{{ activeShot.caption }}</p>
            }
            <div class="tdr-lightbox__actions">
              @if (activeShot.sourceKind === 'webpage' && safeUrl(activeShot.url); as siteHref) {
                <a [href]="siteHref" target="_blank" rel="noopener noreferrer" class="docs-button docs-button--primary docs-button--sm">
                  <span>Open Website</span>
                  <tdb-icon name="arrow-up-right" [size]="13" />
                </a>
              }
              <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="lightboxShot.set(null)">Close</button>
            </div>
          </div>
        </div>
      }
    </section>
  `
})
export class ToolSectionPreviewComponent {
  @Input({ required: true }) section!: ToolDocSection;
  @Input() toolName = 'Tool';

  private readonly sanitizer: DomSanitizer;

  readonly openFaqs = signal<Record<string, boolean>>({});
  readonly lightboxShot = signal<ToolScreenshotItem | null>(null);
  readonly copiedSnippetId = signal<string | null>(null);
  private iframeSafeCache = new Map<string, SafeResourceUrl>();

  constructor(sanitizer: DomSanitizer) {
    this.sanitizer = sanitizer;
  }

  safeUrl(raw?: string): string | null {
    if (!raw || !raw.trim() || !isValidHttpOrMediaUrl(raw)) return null;
    return raw.trim();
  }

  isLocalhostWebUrl(raw?: string): boolean {
    return isLocalhostWebUrl(raw);
  }

  extractHostLabel(raw?: string): string {
    return extractHostLabel(raw);
  }

  safeWebIframeUrl(raw?: string): SafeResourceUrl | null {
    const clean = this.safeUrl(raw);
    if (!clean || !/^https?:\/\//i.test(clean)) return null;
    const cached = this.iframeSafeCache.get(clean);
    if (cached) return cached;
    const trusted = this.sanitizer.bypassSecurityTrustResourceUrl(clean);
    this.iframeSafeCache.set(clean, trusted);
    return trusted;
  }

  onPreviewImgError(shot: ToolScreenshotItem): void {
    if (shot.previewUrl) {
      shot.previewUrl = undefined;
    }
    if (shot.url && /^https?:\/\//i.test(shot.url.trim())) {
      shot.sourceKind = 'webpage';
    }
  }

  splitParagraphs(text?: string): string[] {
    if (!text) return [];
    return text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  }

  nonEmptyStrings(arr?: string[]): string[] {
    return (arr || []).map(s => (s || '').trim()).filter(Boolean);
  }

  nonEmptyFeatures(sec: ToolDocSection) {
    return (sec.features || []).filter(f => f.title.trim() || f.description.trim());
  }

  nonEmptyUseCases(sec: ToolDocSection) {
    return (sec.useCases || []).filter(u => u.title.trim() || u.description.trim());
  }

  nonEmptyScreenshots(sec: ToolDocSection) {
    return (sec.screenshots || []).filter(s => Boolean(this.safeUrl(s.url)));
  }

  nonEmptySteps(sec: ToolDocSection) {
    return (sec.steps || []).filter(s => s.title.trim() || s.description.trim() || s.code?.trim());
  }

  nonEmptyLimitations(sec: ToolDocSection) {
    return (sec.limitations || []).filter(l => l.title.trim() || l.explanation.trim());
  }

  nonEmptyPlans(sec: ToolDocSection) {
    return (sec.plans || []).filter(
      p => p.name.trim() || p.priceLabel?.trim() || p.description?.trim() || p.pricingMode === 'contact' || p.pricingMode === 'free'
    );
  }

  nonEmptyAlternatives(sec: ToolDocSection) {
    return (sec.alternatives || []).filter(a => a.name.trim() || a.description.trim());
  }

  nonEmptyFaqs(sec: ToolDocSection) {
    return (sec.faqs || []).filter(q => q.question.trim() || q.answer.trim());
  }

  resolveFeatureIcon(icon?: string): TdbLucideIconName {
    return resolveToolFeatureIcon(icon);
  }

  getVideoEmbed(url?: string): { kind: 'iframe' | 'video'; safeUrl: SafeResourceUrl } | null {
    const clean = this.safeUrl(url);
    if (!clean) return null;

    const yt = clean.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/);
    if (yt) {
      return {
        kind: 'iframe',
        safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`)
      };
    }

    const vimeo = clean.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeo) {
      return {
        kind: 'iframe',
        safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(`https://player.vimeo.com/video/${vimeo[1]}?dnt=1`)
      };
    }

    return {
      kind: 'video',
      safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(clean)
    };
  }

  formatStepCode(code: string, lang?: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(highlightCodeHtml(code, lang || 'auto', false));
  }

  copySnippet(code: string, id: string): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(code).then(() => {
      this.copiedSnippetId.set(id);
      setTimeout(() => {
        if (this.copiedSnippetId() === id) this.copiedSnippetId.set(null);
      }, 1800);
    }).catch(() => {});
  }

  isFaqOpen(sectionId: string, itemId: string, idx: number): boolean {
    const key = `${sectionId}:${itemId}`;
    const map = this.openFaqs();
    if (key in map) return map[key];
    return idx === 0;
  }

  toggleFaq(sectionId: string, itemId: string, idx: number): void {
    const key = `${sectionId}:${itemId}`;
    const current = this.isFaqOpen(sectionId, itemId, idx);
    this.openFaqs.update(prev => ({ ...prev, [key]: !current }));
  }
}
