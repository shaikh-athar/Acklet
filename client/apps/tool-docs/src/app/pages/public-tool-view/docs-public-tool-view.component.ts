// client/apps/tool-docs/src/app/pages/public-tool-view/docs-public-tool-view.component.ts

import { Component, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Title, Meta } from '@angular/platform-browser';
import { ToolManagementService } from '../../services/tool-management.service';
import { ToolItem } from '../../models/content-management.model';
import { ToolDocRendererComponent } from '../../components/tool-doc-renderer/tool-doc-renderer.component';
import { DocsTooltipComponent } from '../../components/docs-tooltip/docs-tooltip.component';

@Component({
  selector: 'app-docs-public-tool-view',
  standalone: true,
  imports: [CommonModule, RouterLink, ToolDocRendererComponent, DocsTooltipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="docs-reader">
      <header class="docs-reader__header">
        <div class="docs-topbar__inner">
          <a routerLink="/" class="docs-topbar__brand">
            <span class="docs-topbar__logo">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/>
                <path d="M6 6h10"/>
                <path d="M6 10h10"/>
              </svg>
            </span>
            <span class="docs-topbar__title">Acklet Docs</span>
          </a>

          <div class="docs-topbar__actions">
            @if (isDraftPreview() && slug) {
              <a [routerLink]="['/tools-admin', slug]" class="docs-button docs-button--secondary docs-button--sm">
                Return to Editor
              </a>
            }

            <button
              type="button"
              class="docs-icon-button docs-tooltip-below"
              (click)="toggleTheme()"
              aria-label="Toggle theme"
            >
              @if (isDarkTheme()) {
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="4"/>
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
                </svg>
              } @else {
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
                </svg>
              }
              <docs-tooltip [text]="isDarkTheme() ? 'Switch to light mode' : 'Switch to dark mode'" />
            </button>
          </div>
        </div>
      </header>

      <main class="docs-reader__container docs-reader__container--tool">
        @if (loading()) {
          <div class="docs-skeleton--card">
            <div class="docs-skeleton__line docs-skeleton__line--sm"></div>
            <div class="docs-skeleton__line docs-skeleton__line--lg"></div>
            <div class="docs-skeleton__line"></div>
          </div>
        } @else if (notFound()) {
          <div class="docs-not-found">
            <span class="docs-badge docs-badge--draft">404</span>
            <h1 class="docs-not-found__code">404</h1>
            <h2 class="docs-not-found__title">Tool Documentation Not Found</h2>
            <p class="docs-not-found__desc">
              This tool documentation page does not exist or is currently unpublished.
            </p>
            <div class="docs-not-found__actions">
              <a routerLink="/" class="docs-button docs-button--primary docs-button--md">
                Back to Acklet Docs
              </a>
            </div>
          </div>
        } @else if (error()) {
          <div class="docs-empty-state">
            <h2 class="docs-empty-state__title">Unable to Load Tool Documentation</h2>
            <p class="docs-empty-state__desc">{{ error() }}</p>
            <div class="docs-empty-state__actions">
              <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="reload()">Retry</button>
            </div>
          </div>
        } @else if (tool(); as t) {
          <app-tool-doc-renderer
            [tool]="t"
            [sections]="t.docSections || []"
            [showDraftBanner]="isDraftPreview()"
            [bannerMessage]="draftBannerText()"
          />
        }
      </main>

      <footer class="docs-article__footer">
        <p>Tool Documentation · <strong>Acklet Docs</strong></p>
        <a routerLink="/" class="docs-link">Explore Documentation</a>
      </footer>
    </div>
  `
})
export class DocsPublicToolViewComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly toolService = inject(ToolManagementService);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);

  readonly loading = signal<boolean>(true);
  readonly notFound = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly tool = signal<ToolItem | null>(null);
  readonly isDraftPreview = signal<boolean>(false);
  readonly isDarkTheme = signal<boolean>(false);

  slug = '';

  ngOnInit(): void {
    if (typeof document !== 'undefined') {
      const savedTheme = (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
        ? (localStorage.getItem('docs:theme') || localStorage.getItem('acklet:theme'))
        : null) || 'light';
      this.isDarkTheme.set(savedTheme === 'dark');
      this.applyTheme(savedTheme === 'dark');
    }

    const previewFlag = Boolean(this.route.snapshot.data?.['preview']);
    this.isDraftPreview.set(previewFlag);

    this.route.paramMap.subscribe(params => {
      this.slug = params.get('slug') || '';
      if (!this.slug) {
        this.notFound.set(true);
        this.loading.set(false);
        return;
      }
      this.reload();
    });
  }

  draftBannerText(): string {
    const t = this.tool();
    if (!t) return '';
    if (t.status === 'ACTIVE' && t.hasUnpublishedChanges) {
      return 'Private Draft Preview — Showing your unpublished edits. Public readers still see the currently published version.';
    }
    if (t.status === 'ACTIVE') {
      return 'Previewing currently published version.';
    }
    return `Private Draft Preview (${t.status}) — Not visible to public readers.`;
  }

  reload(): void {
    if (!this.slug) return;
    this.loading.set(true);
    this.notFound.set(false);
    this.error.set(null);

    if (this.isDraftPreview()) {
      this.metaService.updateTag({ name: 'robots', content: 'noindex,nofollow' });

      // Check local editor handoff snapshot first so unsaved draft edits render immediately in the separate tab
      if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
        const cached = localStorage.getItem(`tool-docs:preview:${this.slug}`);
        if (cached) {
          try {
            const parsed = JSON.parse(cached) as ToolItem;
            this.tool.set(parsed);
            this.loading.set(false);
            this.applyMeta(parsed, true);
            return;
          } catch {
            // Fall through to authenticated server draft fetch
          }
        }
      }

      this.toolService.getMyToolBySlug(this.slug).subscribe({
        next: res => {
          this.tool.set(res.data);
          this.loading.set(false);
          if (res.data) this.applyMeta(res.data, true);
        },
        error: err => {
          this.loading.set(false);
          if (err.status === 404 || err.status === 403) {
            this.notFound.set(true);
          } else {
            this.error.set(err?.error?.message || 'Unable to load draft preview');
          }
        }
      });
      return;
    }

    // Public route: ONLY ACTIVE tools are returned by GET /api/v1/tools/{slug}
    this.toolService.getToolBySlug(this.slug).subscribe({
      next: res => {
        this.tool.set(res.data);
        this.loading.set(false);
        if (res.data) this.applyMeta(res.data, false);
      },
      error: err => {
        this.loading.set(false);
        if (err.status === 404) {
          this.notFound.set(true);
          this.titleService.setTitle('Tool Documentation Not Found — Acklet Docs');
        } else {
          this.error.set(err?.error?.message || 'Unable to load tool documentation');
        }
      }
    });
  }

  private applyMeta(t: ToolItem, preview: boolean): void {
    const baseTitle = t.seoTitle?.trim() || `${t.name} Documentation — Acklet Docs`;
    this.titleService.setTitle(preview ? `[Preview] ${baseTitle}` : baseTitle);
    const desc = t.seoDescription?.trim() || t.tagline?.trim() || t.description?.trim() || `${t.name} documentation on Acklet Docs.`;
    this.metaService.updateTag({ name: 'description', content: desc });
    this.metaService.updateTag({ property: 'og:title', content: baseTitle });
    this.metaService.updateTag({ property: 'og:description', content: desc });
  }

  toggleTheme(): void {
    const nextDark = !this.isDarkTheme();
    this.isDarkTheme.set(nextDark);
    this.applyTheme(nextDark);
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem('docs:theme', nextDark ? 'dark' : 'light');
    }
  }

  private applyTheme(dark: boolean): void {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', dark);
  }
}
