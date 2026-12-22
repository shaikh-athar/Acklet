// apps/tool-background-remover/src/app/app.component.ts
import { Component, ChangeDetectionStrategy, DestroyRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToolLayoutComponent, ToolShellConfig } from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';

import { TranslocoPipe } from '@jsverse/transloco';
import { tKey } from '@acklet/shared';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="manifest" [config]="shellConfig">
      <div class="bg-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
    }
    .bg-shell-stage {
      width: 100%;
      height: 100%;
      min-height: 0;
      flex: 1 1 0%;
      display: flex;
      flex-direction: column;
      padding: 12px 16px 16px;
      box-sizing: border-box;
      overflow: hidden;
    }
    @media (max-width: 960px) {
      .bg-shell-stage {
        height: auto;
        min-height: 100%;
        overflow: visible;
        padding: 10px 10px 24px;
      }
    }
  `],
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly titleService = inject(Title);
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['background-remover'];
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    this.titleService.setTitle(tKey('background-remover.bgRemover.backgroundRemoverAcklet'));
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        let route = this.router.routerState.snapshot.root;
        while (route.firstChild) {
          route = route.firstChild;
        }
        const nextTitle = typeof route.title === 'string' && route.title.trim()
          ? route.title
          : 'Background Remover — Acklet';
        this.titleService.setTitle(nextTitle);
        if (typeof document !== 'undefined') {
          document.querySelector('.ts-main-scroll-container')?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          requestAnimationFrame(() => {
            const heading = document.querySelector('h1');
            if (heading instanceof HTMLElement) {
              if (!heading.hasAttribute('tabindex')) {
                heading.setAttribute('tabindex', '-1');
              }
              heading.focus({ preventScroll: true });
            }
          });
        }
      });
  }
}
