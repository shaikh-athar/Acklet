// apps/tool-audio-trimmer/src/app/app.component.ts
import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToolAdService, ToolLayoutComponent, ToolShellConfig } from '@acklet/tool-shell';
import { resolveActiveOperationFromLocation, applyOperationSeoTags, tKey } from '@acklet/shared';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { AUDIO_TRIMMER_CONTENT } from '../config/audio-trimmer.content';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="activeManifest()" [config]="shellConfig">
      <div class="audio-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .audio-shell-stage {
      width: 100%;
      padding: 16px 12px 32px;
      box-sizing: border-box;
    }
  `],
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly titleService = inject(Title);
  private readonly adService = inject(ToolAdService);

  readonly activeManifest = signal<ToolRegistryItem>(TOOL_REGISTRY['audio-trimmer']);
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    this.adService.setConfig({
      enabled: false,
      provider: 'none',
      slots: {},
    });

    this.syncManifestFromUrl(this.router.url);

    this.router.events
      .pipe(
        filter((evt): evt is NavigationEnd => evt instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((evt) => {
        this.syncManifestFromUrl(evt.urlAfterRedirects);
      });
  }

  private syncManifestFromUrl(url: string): void {
    const normalized = (url || (typeof window !== 'undefined' ? window.location.pathname : '')).toLowerCase();
    const isConverter = normalized.includes('/audio-converter');
    const activeOp = resolveActiveOperationFromLocation(normalized);

    if (isConverter) {
      this.activeManifest.set(TOOL_REGISTRY['audio-converter']);
      if (activeOp?.toolSlug === 'audio-converter') {
        applyOperationSeoTags(activeOp);
      } else {
        this.titleService.setTitle(tKey('audio-trimmer.app.audioConverterAcklet'));
      }
    } else {
      this.activeManifest.set(TOOL_REGISTRY['audio-trimmer']);
      if (activeOp?.toolSlug === 'audio-trimmer') {
        applyOperationSeoTags(activeOp);
      } else {
        this.titleService.setTitle(tKey(AUDIO_TRIMMER_CONTENT.toolTitle));
      }
    }
  }
}
