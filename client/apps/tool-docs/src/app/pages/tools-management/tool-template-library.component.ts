// client/apps/tool-docs/src/app/pages/tools-management/tool-template-library.component.ts

import { Component, Input, Output, EventEmitter, HostListener, OnDestroy, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToolTemplateCategory, ToolTemplateDefinition } from '../../models/tool-doc.model';
import { TOOL_SECTION_TEMPLATES, TOOL_TEMPLATE_CATEGORIES } from '../../utils/tool-doc-templates.util';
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
                  Choose a ready-made layout for your tool. Only add the sections relevant to your product.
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
                  type="text"
                  class="docs-search-input-box__input"
                  [ngModel]="search()"
                  (ngModelChange)="search.set($event)"
                  placeholder="Search sections (e.g. Pricing, FAQ, Comparison, Video)..."
                  aria-label="Search section templates"
                />
              </div>

              <div class="tdb-library-modal__cats" role="tablist" aria-label="Section categories">
                @for (cat of categories; track cat.id) {
                  <button
                    type="button"
                    role="tab"
                    class="tdb-cat-pill"
                    [class.tdb-cat-pill--active]="activeCategory() === cat.id"
                    [attr.aria-selected]="activeCategory() === cat.id"
                    (click)="activeCategory.set(cat.id)"
                  >
                    {{ cat.label }}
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
  private _open = false;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  @Input()
  set open(val: boolean) {
    if (val === this._open) return;
    this._open = val;
    if (val) {
      this.clearCloseTimer();
      this.closing.set(false);
      this.rendered.set(true);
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

  readonly filteredTemplates = computed(() => {
    const cat = this.activeCategory();
    const q = this.search().trim().toLowerCase();
    return TOOL_SECTION_TEMPLATES.filter(t => {
      if (cat !== 'all' && t.category !== cat) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.sectionType.toLowerCase().includes(q)
      );
    });
  });

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.rendered() && !this.closing()) {
      this.requestClose();
    }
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
