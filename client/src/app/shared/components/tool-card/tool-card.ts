// client/src/app/shared/components/tool-card/tool-card.ts
import { Component, input, computed, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { resolveToolIconEntry, ToolMappedIconComponent } from '@acklet/icons';
import { Tool } from '../../../core/models/tool.model';
import { IconComponent } from '../icon/icon';
import { buildToolSubdomainUrl } from '../../../core/utils/subdomain.util';

import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { hasI18nKey } from '@acklet/shared';
@Component({
  selector: 'app-tool-card',
  standalone: true,
  imports: [CommonModule, IconComponent, ToolMappedIconComponent, TranslocoPipe],
  template: `
    <a
      [href]="toolUrl()"
      class="tool-card-root"
      (pointerenter)="hovered.set(true)"
      (pointerleave)="hovered.set(false)"
      (focusin)="focused.set(true)"
      (focusout)="focused.set(false)"
    >
      <!-- Top badges -->
      <div class="card-badges">
        @if (tool().isNew) { <span class="badge badge-accent">{{ 'portal.toolDetail.new' | transloco }}</span> }
        @if (tool().isTrending) { <span class="badge badge-brand">{{ 'portal.toolDetail.trending' | transloco }}</span> }
        @if (tool().isFeatured) { <span class="badge badge-warning">{{ 'portal.toolCard.featured' | transloco }}</span> }
      </div>

      <!-- Icon -->
      <div class="card-icon-wrap">
        @if (hasMappedIcon()) {
          <app-tool-mapped-icon [toolId]="tool().slug" [size]="20" [active]="hovered() || focused()" class="card-icon" />
        } @else {
          <app-icon [name]="tool().icon || 'code'" class="card-icon size-5" />
        }
      </div>

      <!-- Content -->
      <div class="card-content">
        <div class="card-category">{{ resolvedCategory() }}</div>
        <h3 class="card-title">{{ resolvedName() }}</h3>
        <p class="card-desc">{{ resolvedDescription() }}</p>
      </div>

      <!-- Hover arrow -->
      <div class="card-arrow">
        <app-icon name="arrow-up-right" class="size-4" />
      </div>
    </a>
  `,
  styles: [`
    .tool-card-root {
      display: flex; flex-direction: column; gap: 0.875rem;
      padding: 1.5rem; border-radius: var(--radius-xl); text-decoration: none;
      background: var(--color-surface-900);
      border: 1px solid rgba(0, 0, 0, 0.05);
      transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
      position: relative; overflow: hidden; cursor: pointer;
    }
    
    .tool-card-root:hover {
      background: var(--color-surface-800);
      border-color: rgba(0, 0, 0, 0.12);
      transform: translateY(-4px) scale(1.02);
      box-shadow: var(--shadow-card-hover);
      z-index: 1;
    }
    .tool-card-root:hover .card-arrow { opacity: 1; transform: translate(0,0); }

    .card-badges { display: flex; gap: 0.375rem; flex-wrap: wrap; min-height: 20px; }
    
    .card-icon-wrap {
      width: 44px; height: 44px; border-radius: var(--radius-lg);
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0;
      background: rgba(0, 0, 0, 0.02);
      border: 1px solid rgba(0, 0, 0, 0.05);
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .tool-card-root:hover .card-icon-wrap {
      background: rgba(0, 0, 0, 0.04) !important;
      border-color: rgba(0, 0, 0, 0.08) !important;
    }
    .card-icon {
      color: var(--color-neutral-400);
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .tool-card-root:hover .card-icon {
      color: var(--color-violet-600);
    }

    .card-content { display: flex; flex-direction: column; gap: 0.35rem; flex: 1; }
    .card-category { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-neutral-500); transition: color 0.3s; }
    .card-title { font-size: 1rem; font-weight: 600; color: var(--color-neutral-100); line-height: 1.35; }
    .card-desc { font-size: 0.8rem; color: var(--color-neutral-400); line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

    .card-arrow {
      position: absolute; top: 1.25rem; right: 1.25rem;
      width: 26px; height: 26px; border-radius: var(--radius-md);
      display: flex; align-items: center; justify-content: center;
      background: rgba(0, 0, 0, 0.02); border: 1px solid rgba(0, 0, 0, 0.06);
      color: var(--color-neutral-400);
      opacity: 0; transform: translate(4px, -4px);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .tool-card-root:hover .card-arrow {
      background: rgba(0, 0, 0, 0.04);
      border-color: rgba(0, 0, 0, 0.1);
      color: var(--color-accent-500);
    }
  `],
})
export class ToolCardComponent {
  private readonly transloco = inject(TranslocoService, { optional: true });
  readonly tool = input.required<Tool>();
  readonly hovered = signal<boolean>(false);
  readonly focused = signal<boolean>(false);
  readonly hasMappedIcon = computed(() => !!resolveToolIconEntry(this.tool().slug));
  readonly toolUrl = computed(() => buildToolSubdomainUrl(this.tool().slug));

  resolvedName(): string {
    const t = this.tool();
    const key = `tools.${t.slug}.name`;
    return this.transloco && hasI18nKey(key) ? this.transloco.translate(key) : t.name;
  }

  resolvedDescription(): string {
    const t = this.tool();
    const key = `tools.${t.slug}.shortDescription`;
    if (this.transloco && hasI18nKey(key)) return this.transloco.translate(key);
    return t.shortDescription || t.description || '';
  }

  resolvedCategory(): string {
    const raw = this.tool().categoryName || this.tool().category || 'Utility';
    const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const key = `portal.categories.${slug}`;
    return this.transloco && hasI18nKey(key) ? this.transloco.translate(key) : raw;
  }
}

