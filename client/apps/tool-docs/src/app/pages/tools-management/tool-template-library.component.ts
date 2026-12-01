// client/apps/tool-docs/src/app/pages/tools-management/tool-template-library.component.ts

import { Component, Input, Output, EventEmitter, HostListener, OnDestroy, ElementRef, ViewChild, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToolTemplateCategory, ToolTemplateDefinition } from '../../models/tool-doc.model';
import { TOOL_SECTION_TEMPLATES, TOOL_TEMPLATE_CATEGORIES } from '../../utils/tool-doc-templates.util';
import { runFilterGridTransition, syncSlidingPillIndicator } from '../../utils/docs-reorder-animation.util';
import { TdbLucideIconComponent } from '../../components/tdb-lucide-icon/tdb-lucide-icon.component';

@Component({
  selector: 'app-tool-template-library',
  standalone: true,
  imports: [CommonModule, FormsModule, TdbLucideIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rendered()) {
      <div
        class="docs-dialog tdb-library-backdrop"
        [class.tdb-library-backdrop--closing]="closing()"
        (click)="requestClose()"
        role="dialog"
        aria-modal="true"
        aria-label="Add documentation section"
      >
        <div class="docs-dialog__backdrop tdb-library-scrim"></div>
        <div
          class="tdb-library-modal"
          [class.tdb-library-modal--closing]="closing()"
          (animationend)="onModalAnimationEnd($event)"
          (click)="$event.stopPropagation()"
        >
          <div class="tdb-library-modal__top">
            <header class="tdb-library-modal__header">
              <div>
                <h2 class="tdb-library-modal__title">Add Documentation Section</h2>
                <p class="tdb-library-modal__subtitle">
                  Pick the sections relevant to your product.
                </p>
              </div>
              <button type="button" class="docs-icon-button" (click)="requestClose()" aria-label="Close section library">
                <tdb-icon name="x" [size]="16" />
              </button>
            </header>

            <div class="tdb-library-modal__filters">
              <div class="docs-search-input-box tdb-library-modal__search">
                <span class="docs-search-input-box__icon">
                  <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8" stroke-width="2" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" stroke-width="2" />
                  </svg>
                </span>
                <input
                  #librarySearchInput
                  type="text"
                  class="docs-search-input-box__input"
                  [ngModel]="search()"
                  (ngModelChange)="onSearchChange($event)"
                  placeholder="Search sections (e.g. Pricing, FAQ, Comparison, Video)..."
                  aria-label="Search section templates"
                />
                @if (!search().trim()) {
                  <kbd class="tdb-kbd-hint" aria-hidden="true">/</kbd>
                } @else {
                  <button
                    type="button"
                    class="tdb-search-clear"
                    (click)="clearSearch()"
                    aria-label="Clear search query"
                  >
                    <tdb-icon name="x" [size]="13" />
                  </button>
                }
              </div>

              <div class="tdb-library-modal__cats" role="tablist" aria-label="Section categories">
                <span class="tdb-cat-slider" aria-hidden="true"></span>
                @for (cat of categories; track cat.id) {
                  <button
                    type="button"
                    role="tab"
                    class="tdb-cat-pill"
                    [class.tdb-cat-pill--active]="activeCategory() === cat.id"
                    [attr.aria-selected]="activeCategory() === cat.id"
                    [attr.data-cat-id]="cat.id"
                    (click)="setCategory(cat.id)"
                  >
                    <span class="tdb-cat-pill__label">{{ cat.label }}</span>
                    <span class="tdb-cat-pill__count">{{ categoryCount(cat.id) }}</span>
                  </button>
                }
              </div>
            </div>
          </div>

          <div class="tdb-library-modal__body">
            <div class="tdb-library-modal__grid">
              @for (tpl of filteredTemplates(); track tpl.id) {
                <button
                  type="button"
                  class="tdb-tpl-card"
                  [attr.data-template-id]="tpl.id"
                  (click)="chooseTemplate(tpl)"
                >
                  <div class="tdb-tpl-card__preview" [attr.data-style]="tpl.previewStyle" aria-hidden="true">
                    @switch (tpl.previewStyle) {
                      @case ('grid') {
                        <div class="tdb-mini-grid"><span></span><span></span><span></span><span></span></div>
                      }
                      @case ('list') {
                        <div class="tdb-mini-list"><span></span><span></span><span></span></div>
                      }
                      @case ('gallery') {
                        <div class="tdb-mini-gallery"><span></span><span></span><span></span></div>
                      }
                      @case ('video') {
                        <div class="tdb-mini-video"><tdb-icon name="play" [size]="14" /></div>
                      }
                      @case ('steps') {
                        <div class="tdb-mini-steps"><span>1</span><span>2</span><span>3</span></div>
                      }
                      @case ('specs') {
                        <div class="tdb-mini-specs">
                          <span><em>OS</em><i></i></span>
                          <span><em>CPU</em><i></i></span>
                        </div>
                      }
                      @case ('integrations') {
                        <div class="tdb-mini-integrations">
                          <span></span><i aria-hidden="true"></i><span></span><i aria-hidden="true"></i><span></span>
                        </div>
                      }
                      @case ('shortcuts') {
                        <div class="tdb-mini-shortcuts">
                          <span>⌘K</span><i aria-hidden="true"></i>
                          <span>⇧P</span><i aria-hidden="true"></i>
                        </div>
                      }
                      @case ('troubleshooting') {
                        <div class="tdb-mini-trouble">
                          <span>!</span><i></i>
                          <span class="ok">✓</span><i></i>
                        </div>
                      }
                      @case ('security') {
                        <div class="tdb-mini-security">
                          <tdb-icon name="lock" [size]="13" />
                          <span><i></i><i></i></span>
                        </div>
                      }
                      @case ('timeline') {
                        <div class="tdb-mini-timeline">
                          <span><b>v2.0</b><i></i></span>
                          <span><b>v1.4</b><i></i></span>
                        </div>
                      }
                      @case ('pricing') {
                        <div class="tdb-mini-pricing"><span></span><span class="hi"></span><span></span></div>
                      }
                      @case ('split') {
                        <div class="tdb-mini-split"><span>+</span><span>−</span></div>
                      }
                      @case ('table') {
                        <div class="tdb-mini-table"><span></span><span></span><span></span><span></span></div>
                      }
                      @case ('accordion') {
                        <div class="tdb-mini-accordion"><span>+ FAQ 1</span><span>+ FAQ 2</span></div>
                      }
                      @case ('banner') {
                        <div class="tdb-mini-banner"><span>Headline</span><span class="btn">CTA</span></div>
                      }
                      @case ('blocks') {
                        <div class="tdb-mini-blocks"><span>H1</span><span>Code / Diagram</span></div>
                      }
                      @default {
                        <div class="tdb-mini-prose"><span></span><span></span><span class="short"></span></div>
                      }
                    }
                  </div>
                  <div class="tdb-tpl-card__meta">
                    <div class="tdb-tpl-card__title-row">
                      <span class="tdb-tpl-card__name">{{ tpl.name }}</span>
                      <span class="tdb-tpl-card__add">+ Add</span>
                    </div>
                    <p class="tdb-tpl-card__desc">{{ tpl.description }}</p>
                  </div>
                </button>
              } @empty {
                <div class="tdb-library-modal__empty">
                  <p>No section templates match "{{ search() }}".</p>
                  <button type="button" class="tdb-cat-pill tdb-cat-pill--active" (click)="resetFilters()">
                    Show all sections
                  </button>
                </div>
              }
            </div>
          </div>
        </div>
      </div>
    }
  `
})
export class ToolTemplateLibraryComponent implements OnDestroy {
  private readonly hostEl = inject(ElementRef<HTMLElement>, { optional: true });
  @ViewChild('librarySearchInput') searchInputRef?: ElementRef<HTMLInputElement>;
  private _open = false;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  @Input()
  set open(val: boolean) {
    if (val === this._open) return;
    this._open = val;
    if (val) {
      this.clearCloseTimer();
      this.activeCategory.set('all');
      this.search.set('');
      this.closing.set(false);
      this.rendered.set(true);
      this.syncCategorySlider(true);
    } else if (this.rendered()) {
      this.startClosingAnimation();
    }
  }
  get open(): boolean {
    return this._open;
  }

  @Output() closed = new EventEmitter<void>();
  @Output() templateSelected = new EventEmitter<ToolTemplateDefinition>();

  readonly rendered = signal<boolean>(false);
  readonly closing = signal<boolean>(false);

  readonly categories = TOOL_TEMPLATE_CATEGORIES;
  readonly activeCategory = signal<ToolTemplateCategory>('all');
  readonly search = signal<string>('');

  private readonly searchMatchedTemplates = computed(() => {
    const q = this.search().trim().toLowerCase();
    if (!q) return TOOL_SECTION_TEMPLATES;
    return TOOL_SECTION_TEMPLATES.filter(
      t =>
        t.name.toLowerCase().includes(q) ||
        t.shortLabel.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.sectionType.toLowerCase().includes(q)
    );
  });

  readonly categoryCounts = computed<Record<string, number>>(() => {
    const matched = this.searchMatchedTemplates();
    const counts: Record<string, number> = { all: matched.length };
    for (const tpl of matched) {
      counts[tpl.category] = (counts[tpl.category] || 0) + 1;
    }
    return counts;
  });

  readonly filteredTemplates = computed(() => {
    const cat = this.activeCategory();
    const matched = this.searchMatchedTemplates();
    if (cat === 'all') return matched;
    return matched.filter(t => t.category === cat);
  });

  categoryCount(catId: ToolTemplateCategory): number {
    return this.categoryCounts()[catId] ?? 0;
  }

  private getModalElement(selector: string): HTMLElement | null {
    return (this.hostEl?.nativeElement?.querySelector(selector) as HTMLElement | null) ?? null;
  }

  private syncCategorySlider(immediate = false): void {
    if (typeof document === 'undefined') return;
    syncSlidingPillIndicator(
      this.getModalElement('.tdb-library-modal__cats'),
      '.tdb-cat-pill--active',
      '.tdb-cat-slider',
      immediate
    );
  }

  setCategory(catId: ToolTemplateCategory): void {
    if (this.activeCategory() === catId) return;
    const gridEl = this.getModalElement('.tdb-library-modal__grid');
    runFilterGridTransition(gridEl, '.tdb-tpl-card', 'data-template-id', () => {
      this.activeCategory.set(catId);
    });
    this.syncCategorySlider(false);
    const bodyEl = this.getModalElement('.tdb-library-modal__body');
    if (bodyEl && bodyEl.scrollTop > 20) {
      bodyEl.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  onSearchChange(query: string): void {
    const gridEl = this.getModalElement('.tdb-library-modal__grid');
    runFilterGridTransition(gridEl, '.tdb-tpl-card', 'data-template-id', () => {
      this.search.set(query);
    });
    this.syncCategorySlider(false);
  }

  clearSearch(): void {
    if (!this.search()) return;
    this.onSearchChange('');
  }

  resetFilters(): void {
    const gridEl = this.getModalElement('.tdb-library-modal__grid');
    runFilterGridTransition(gridEl, '.tdb-tpl-card', 'data-template-id', () => {
      this.search.set('');
      this.activeCategory.set('all');
    });
    this.syncCategorySlider(false);
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.rendered() && !this.closing()) {
      this.syncCategorySlider(true);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.rendered() && !this.closing()) {
      this.requestClose();
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeyDown(event: KeyboardEvent): void {
    if (!this.rendered() || this.closing()) return;
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const inputEl =
      this.searchInputRef?.nativeElement ??
      (this.getModalElement('.docs-search-input-box__input') as HTMLInputElement | null);
    inputEl?.focus();
    inputEl?.select();
  }

  private clearCloseTimer(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  private startClosingAnimation(): void {
    if (this.closing()) return;
    this.closing.set(true);
    this.clearCloseTimer();
    this.closeTimer = setTimeout(() => {
      this.finishClose();
    }, 220);
  }

  private finishClose(): void {
    this.clearCloseTimer();
    this.rendered.set(false);
    this.closing.set(false);
    this.activeCategory.set('all');
    this.search.set('');
  }

  onModalAnimationEnd(event: AnimationEvent): void {
    if (event.animationName === 'tdbModalExit') {
      this.finishClose();
    }
  }

  requestClose(): void {
    if (this.closing()) return;
    this._open = false;
    this.startClosingAnimation();
    this.closed.emit();
  }

  chooseTemplate(tpl: ToolTemplateDefinition): void {
    this.templateSelected.emit(tpl);
  }

  ngOnDestroy(): void {
    this.clearCloseTimer();
  }
}
