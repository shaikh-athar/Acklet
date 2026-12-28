import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import {
  FeedbackContextService,
  FileTransferService,
  ToastService,
  ToolAdService,
  ToolLayoutComponent,
  ToolShellConfig,
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { VARIANT_HERO_COPY } from '../config/video-trimmer.content';
import type { ToolVariant } from '../lib/presets';
import { validateVideoFile } from '../lib/validation';
import { VideoTrimmerStateService } from '../services/video-trimmer-state.service';

export function resolveToolVariantFromUrl(url: string): ToolVariant {
  const normalized = (url || '').toLowerCase();
  const queryTool =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('tool')?.toLowerCase()
      : null;

  if (
    normalized.includes('/gif-maker') ||
    normalized.includes('/video-to-gif') ||
    normalized.includes('/mp4-to-gif') ||
    queryTool === 'gif-maker' ||
    queryTool === 'video-to-gif' ||
    queryTool === 'mp4-to-gif'
  ) {
    return 'gif-maker';
  }
  return 'video-editor';
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToolLayoutComponent],
  providers: [VideoTrimmerStateService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-shell [tool]="activeManifest()" [config]="shellConfig" (filesDropped)="onShellFilesDropped($event)">
      <div class="vt-shell-stage">
        <router-outlet />
      </div>
    </ts-shell>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        min-height: 0;
      }

      .vt-shell-stage {
        width: 100%;
        height: 100%;
        min-height: 0;
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        box-sizing: border-box;
      }

      @media (max-width: 960px) {
        :host,
        .vt-shell-stage {
          height: auto;
          flex: 0 0 auto;
        }
      }
    `,
  ],
})
export class AppComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly titleService = inject(Title);
  private readonly adService = inject(ToolAdService);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  private readonly state = inject(VideoTrimmerStateService);

  readonly activeManifest = signal<ToolRegistryItem>(TOOL_REGISTRY['video-trimmer']);
  readonly shellConfig: ToolShellConfig = {
    layout: 'fullBleed',
    showDescriptionCard: false,
  };

  constructor() {
    this.adService.setConfig({ enabled: false, provider: 'none', slots: {} });
    const initialUrl =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : this.router.url;
    this.syncVariantFromUrl(initialUrl);

    this.router.events
      .pipe(
        filter((evt): evt is NavigationEnd => evt instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((evt) => {
        this.syncVariantFromUrl(evt.urlAfterRedirects || evt.url);
      });
  }

  ngOnInit(): void {
    const currentUrl =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : this.router.url;
    this.syncVariantFromUrl(currentUrl);
    const pending = this.fileTransfer?.consumePendingFiles() ?? [];
    if (pending.length > 0) {
      this.onShellFilesDropped(pending);
    }
  }

  onShellFilesDropped(files: File[]): void {
    if (!files || files.length === 0) return;
    const file = files[0];
    const check = validateVideoFile(file);
    if (!check.valid) {
      const msg = check.message ?? 'Unsupported video file.';
      console.warn('[VideoEditor] Dropped file rejected:', { name: file.name, type: file.type, size: file.size, reason: msg });
      this.toast?.error(msg, check.title ?? 'Invalid file', { durationMs: 5000 });
      return;
    }
    const url = URL.createObjectURL(file);
    this.state.setFile(file, url);
  }

  private syncVariantFromUrl(url: string): void {
    const variant = resolveToolVariantFromUrl(url);
    const manifestKey = variant === 'gif-maker' ? 'gif-maker' : 'video-trimmer';
    const manifest = TOOL_REGISTRY[manifestKey] || TOOL_REGISTRY['video-trimmer'];
    this.activeManifest.set(manifest);
    this.state.setToolVariant(variant);
    this.titleService.setTitle(VARIANT_HERO_COPY[variant].pageTitle);
    this.feedbackCtx?.syncFromRoute(manifest, url);
  }
}
