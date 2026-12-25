import {
  ChangeDetectionStrategy,
  Component,
  ComponentRef,
  EnvironmentInjector,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewContainerRef,
  inject,
  signal,
} from '@angular/core';
import { Router, type Routes } from '@angular/router';
import {
  applyOperationSeoTags,
  isToolsHubHostname,
  resolveOperationRouteFromPath,
  resolveToolConfig,
} from '@acklet/shared';
import {
  EcosystemNavigationService,
  FileTransferService,
  type EcosystemNavigateOptions,
} from '@acklet/tool-shell';

interface SuspendedToolFrame {
  readonly frameId: string;
  readonly slug: string;
  readonly url: string;
  readonly routes: Routes;
  readonly ref: ComponentRef<unknown>;
  readonly scrollPositions: Array<{ selector: string; top: number }>;
}

const MAX_SUSPENDED_FRAMES = 6;

/**
 * Persistent single-runtime SPA host for tools.acklet.com and `?tool=<slug>`.
 * Swaps lazy-loaded tool roots in memory using the root Angular Router so
 * FileTransferService, ToolEventService, and EcosystemSessionService remain alive
 * across tool transitions without localStorage or sessionStorage.
 */
@Component({
  selector: 'acklet-tools-spa-host, app-root',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100dvh;
        min-height: 0;
        overflow: hidden;
      }

      :host ::ng-deep > *:not(ng-container) {
        display: flex;
        flex-direction: column;
        width: 100%;
        height: 100%;
        min-height: 0;
        flex: 1 1 0;
      }
    `,
  ],
  template: `<ng-container #toolOutlet />`,
})
export class ToolsSpaHostComponent implements OnInit, OnDestroy {
  @ViewChild('toolOutlet', { read: ViewContainerRef, static: true })
  outlet!: ViewContainerRef;

  private readonly rootInjector = inject(EnvironmentInjector);
  private readonly router = inject(Router);
  private readonly ecoNav = inject(EcosystemNavigationService);
  private readonly fileTransfer = inject(FileTransferService);

  private unregisterNav: (() => void) | null = null;
  private activeRef: ComponentRef<unknown> | null = null;
  private activeRoutes: Routes = [];
  private currentFrameId = 'eco-frame-0';
  private frameSeq = 0;
  private activeLoadSeq = 0;
  private readonly suspendedFrames = new Map<string, SuspendedToolFrame>();

  readonly activeTarget = signal<string>('');

  private readonly onPopState = () => {
    void this.syncFromLocation();
  };

  ngOnInit(): void {
    this.unregisterNav = this.ecoNav.registerHostHandler(
      (targetPath, options) => this.navigateInMemory(targetPath, options),
      () => {
        if (typeof window === 'undefined') return false;
        window.history.back();
        return true;
      }
    );
    if (typeof window !== 'undefined') {
      const baseState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      if (!(baseState as { ackletEcoFrameId?: string }).ackletEcoFrameId) {
        window.history.replaceState(
          { ...baseState, ackletEcoFrameId: this.currentFrameId },
          '',
          window.location.href
        );
      } else {
        this.currentFrameId = (baseState as { ackletEcoFrameId: string }).ackletEcoFrameId;
      }
      window.addEventListener('popstate', this.onPopState);
      void this.syncFromLocation();
    }
  }

  ngOnDestroy(): void {
    this.unregisterNav?.();
    this.unregisterNav = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('popstate', this.onPopState);
    }
    this.destroyActiveTool();
    this.clearSuspendedFrames();
  }

  private navigateInMemory(targetPath: string, options?: EcosystemNavigateOptions): boolean {
    if (typeof window === 'undefined') return false;

    const cleanTarget = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
    const hostname = window.location.hostname;
    const prevUrl = `${window.location.pathname}${window.location.search}`;
    const originToolId = options?.originToolId ?? this.activeTarget();

    if (this.activeRef && this.activeTarget() && originToolId) {
      const prevState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      const originFrameId = this.currentFrameId;
      window.history.replaceState(
        { ...prevState, ackletEcoFrameId: originFrameId },
        '',
        window.location.href
      );
      this.suspendActiveTool(originFrameId, prevUrl);
      this.ecoNav.pushOrigin({
        frameId: originFrameId,
        sourceToolId: originToolId,
        sourceToolName: options?.originToolName || originToolId,
        originUrl: options?.originUrl || prevUrl,
      });
    }

    const nextFrameId = `eco-frame-${++this.frameSeq}`;
    this.currentFrameId = nextFrameId;
    const nextState = { ackletEcoFrameId: nextFrameId };

    if (isToolsHubHostname(hostname)) {
      window.history.pushState(nextState, '', cleanTarget);
    } else {
      const slug = cleanTarget.replace(/^\/+/, '').split('/')[0];
      const nextSearch = slug === '' || slug === 'hub' ? '?tool=hub' : `?tool=${slug}`;
      window.history.pushState(nextState, '', `${window.location.pathname}${nextSearch}`);
    }

    void this.syncFromLocation();
    return true;
  }

  private async syncFromLocation(): Promise<void> {
    if (typeof window === 'undefined') return;
    const histState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as { ackletEcoFrameId?: string })
        : null;
    const targetFrameId = histState?.ackletEcoFrameId ?? null;

    if (targetFrameId && targetFrameId !== this.currentFrameId && this.suspendedFrames.has(targetFrameId)) {
      const targetFrame = this.suspendedFrames.get(targetFrameId)!;
      this.suspendedFrames.delete(targetFrameId);

      // Keep current frame in memory briefly too so browser Forward also stays intact
      if (this.activeRef && this.activeTarget()) {
        const curUrl = `${window.location.pathname}${window.location.search}`;
        this.suspendActiveTool(this.currentFrameId, curUrl);
      }

      await this.restoreSuspendedFrame(targetFrame);
      this.ecoNav.syncToFrameId(targetFrame.frameId);
      return;
    }

    if (targetFrameId) {
      this.currentFrameId = targetFrameId;
    } else {
      const fallbackFrameId = `eco-frame-${++this.frameSeq}`;
      this.currentFrameId = fallbackFrameId;
      window.history.replaceState(
        { ackletEcoFrameId: fallbackFrameId },
        '',
        window.location.href
      );
    }
    this.ecoNav.syncToFrameId(this.currentFrameId);

    const { pathname, search, hash } = window.location;
    const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '');
    const urlParams = new URLSearchParams(search);
    const queryTool = urlParams.get('tool')?.toLowerCase() ?? null;
    const hostname = window.location.hostname;

    if (!isToolsHubHostname(hostname) && queryTool) {
      if (queryTool === 'hub' || queryTool === 'tools') {
        await this.mountTarget('hub', normalizedPath);
        return;
      }
      const cfg = resolveToolConfig(queryTool);
      if (cfg) {
        await this.mountTarget(cfg.slug, normalizedPath);
        return;
      }
      await this.mountTarget('404', normalizedPath);
      return;
    }

    const resolution = resolveOperationRouteFromPath(pathname);
    if (resolution.kind === 'hub' && queryTool && resolveToolConfig(queryTool)) {
      await this.mountTarget(resolveToolConfig(queryTool)!.slug, normalizedPath);
    } else if (resolution.kind === 'hub') {
      await this.mountTarget('hub', normalizedPath);
    } else if (resolution.kind === 'redirect-to-tool') {
      window.history.replaceState(null, '', `${resolution.redirectPath}${search}${hash}`);
      await this.mountTarget(resolution.toolSlug, normalizedPath);
    } else if (resolution.kind === 'operation') {
      const canonicalPath = `/${resolution.toolSlug}/${resolution.operation.operationSlug}`;
      if (normalizedPath !== canonicalPath) {
        window.history.replaceState(null, '', `${canonicalPath}${search}${hash}`);
      }
      applyOperationSeoTags(resolution.operation);
      await this.mountTarget(resolution.toolSlug, canonicalPath);
    } else if (resolution.kind === 'tool') {
      const resolvedSlug = resolution.toolSlug;
      const firstSeg = normalizedPath.replace(/^\/+/, '').split('/')[0];
      let effectivePath = normalizedPath;
      if (firstSeg && firstSeg !== resolvedSlug && firstSeg !== 'notes') {
        const remainder =
          firstSeg === 'tools'
            ? normalizedPath.replace(/^\/tools\/[^/]+/i, '')
            : normalizedPath.replace(new RegExp(`^/${firstSeg}`, 'i'), '');
        effectivePath = `/${resolvedSlug}${remainder}`;
        window.history.replaceState(null, '', `${effectivePath}${search}${hash}`);
      }
      await this.mountTarget(resolvedSlug, effectivePath);
    } else {
      await this.mountTarget('404', normalizedPath);
    }
  }

  private async mountTarget(slug: string, normalizedPath: string): Promise<void> {
    const seq = ++this.activeLoadSeq;
    try {
      const loaded = await this.loadToolDefinition(slug, normalizedPath);
      if (seq !== this.activeLoadSeq) return;

      this.destroyActiveTool();
      this.activeTarget.set(slug);
      this.activeRoutes = loaded.routes;
      this.fileTransfer.clearDragging();
      this.router.resetConfig(loaded.routes);

      this.activeRef = this.outlet.createComponent(loaded.component as any, {
        environmentInjector: this.rootInjector,
      });
      this.activeRef.changeDetectorRef.detectChanges();

      if (loaded.routes.length > 0 && typeof window !== 'undefined') {
        const targetUrl = `${window.location.pathname}${window.location.search}`;
        const curState = window.history.state;
        await this.router.navigateByUrl(targetUrl, { replaceUrl: true });
        // Preserve ackletEcoFrameId stamped before Angular Router replaced URL state
        if (curState && typeof curState === 'object' && 'ackletEcoFrameId' in curState) {
          const updated =
            window.history.state && typeof window.history.state === 'object'
              ? window.history.state
              : {};
          if (!('ackletEcoFrameId' in updated)) {
            window.history.replaceState(
              { ...updated, ackletEcoFrameId: (curState as { ackletEcoFrameId: string }).ackletEcoFrameId },
              '',
              window.location.href
            );
          }
        }
        this.activeRef?.changeDetectorRef.detectChanges();
      }
    } finally {
      this.ecoNav.isSuspendingTransition.set(false);
    }
  }

  private suspendActiveTool(frameId: string, url: string): void {
    const ref = this.activeRef;
    const slug = this.activeTarget();
    if (!ref || !slug) return;

    this.ecoNav.isSuspendingTransition.set(true);
    const scrollPositions = this.captureScrollPositions();
    const existing = this.suspendedFrames.get(frameId);
    if (existing && existing.ref !== ref) {
      try {
        existing.ref.destroy();
      } catch {
        // Ignore teardown errors
      }
    }

    const idx = this.outlet.indexOf(ref.hostView);
    if (idx >= 0) {
      this.outlet.detach(idx);
    }
    this.activeRef = null;

    this.suspendedFrames.set(frameId, {
      frameId,
      slug,
      url,
      routes: this.activeRoutes,
      ref,
      scrollPositions,
    });

    while (this.suspendedFrames.size > MAX_SUSPENDED_FRAMES) {
      const oldestKey = this.suspendedFrames.keys().next().value as string | undefined;
      if (!oldestKey) break;
      const oldest = this.suspendedFrames.get(oldestKey);
      this.suspendedFrames.delete(oldestKey);
      if (oldest) {
        try {
          oldest.ref.destroy();
        } catch {
          // Ignore teardown errors
        }
      }
    }
  }

  private async restoreSuspendedFrame(frame: SuspendedToolFrame): Promise<void> {
    try {
      this.ecoNav.isSuspendingTransition.set(true);
      this.activeTarget.set(frame.slug);
      this.activeRoutes = frame.routes;
      this.currentFrameId = frame.frameId;
      this.fileTransfer.clearDragging();
      this.router.resetConfig(frame.routes);
      this.outlet.insert(frame.ref.hostView);
      this.activeRef = frame.ref;
      frame.ref.changeDetectorRef.detectChanges();

      if (frame.routes.length > 0 && typeof window !== 'undefined') {
        const curState = window.history.state;
        await this.router.navigateByUrl(frame.url, { replaceUrl: true });
        if (curState && typeof curState === 'object' && 'ackletEcoFrameId' in curState) {
          const updated =
            window.history.state && typeof window.history.state === 'object'
              ? window.history.state
              : {};
          window.history.replaceState(
            { ...updated, ackletEcoFrameId: (curState as { ackletEcoFrameId: string }).ackletEcoFrameId },
            '',
            window.location.href
          );
        }
        this.activeRef?.changeDetectorRef.detectChanges();
      }
      this.restoreScrollPositions(frame.scrollPositions);
    } finally {
      this.ecoNav.isSuspendingTransition.set(false);
    }
  }

  private captureScrollPositions(): Array<{ selector: string; top: number }> {
    if (typeof document === 'undefined') return [];
    const selectors = ['.ts-main-scroll-container', '.vt-page-wrapper'];
    const result: Array<{ selector: string; top: number }> = [];
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el && el.scrollTop > 0) {
        result.push({ selector, top: el.scrollTop });
      }
    }
    return result;
  }

  private restoreScrollPositions(positions: Array<{ selector: string; top: number }>): void {
    if (typeof document === 'undefined' || positions.length === 0) return;
    requestAnimationFrame(() => {
      for (const { selector, top } of positions) {
        const el = document.querySelector(selector);
        if (el) el.scrollTop = top;
      }
    });
  }

  private clearSuspendedFrames(): void {
    for (const frame of this.suspendedFrames.values()) {
      try {
        frame.ref.destroy();
      } catch {
        // Ignore teardown errors
      }
    }
    this.suspendedFrames.clear();
  }

  private destroyActiveTool(): void {
    if (this.activeRef) {
      try {
        this.activeRef.destroy();
      } catch {
        // Ignore teardown errors from third-party libraries
      }
      this.activeRef = null;
    }
    this.outlet.clear();
  }

  private async loadToolDefinition(
    slug: string,
    normalizedPath: string
  ): Promise<{ component: unknown; routes: Routes }> {
    if (slug === 'hub') {
      const { AppComponent } = await import('../../apps/tools-hub/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'clipboard') {
      const { AppComponent } = await import('../../apps/tool-online-clipboard/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'qr-generator') {
      if (
        /^\/(?:tools\/)?qr(?:-generator)?\/(?:view|notes)\//i.test(normalizedPath) ||
        normalizedPath.startsWith('/notes/')
      ) {
        const [{ QrLandingViewerComponent }, { QrNotesViewerComponent }] = await Promise.all([
          import('../../apps/tool-qr-generator/src/components/landing-viewer/landing-viewer.component'),
          import('../../apps/tool-qr-generator/src/components/notes-viewer/notes-viewer.component'),
        ]);
        const qrViewerRoutes: Routes = [
          { path: 'qr-generator/view/:code', component: QrLandingViewerComponent, title: 'qr-generator.routes.qrDestinationTitle' },
          { path: 'qr-generator/notes/:code', component: QrNotesViewerComponent, title: 'qr-generator.routes.sharedNoteTitle' },
          { path: 'tools/qr-generator/view/:code', component: QrLandingViewerComponent, title: 'qr-generator.routes.qrDestinationTitle' },
          { path: 'tools/qr-generator/notes/:code', component: QrNotesViewerComponent, title: 'qr-generator.routes.sharedNoteTitle' },
          { path: 'notes/:code', component: QrNotesViewerComponent, title: 'qr-generator.routes.sharedNoteTitle' },
          { path: '**', redirectTo: 'qr-generator' },
        ];
        return {
          component: normalizedPath.includes('/notes/')
            ? QrNotesViewerComponent
            : QrLandingViewerComponent,
          routes: qrViewerRoutes,
        };
      }
      const { AppComponent } = await import('../../apps/tool-qr-generator/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'barcode-generator') {
      const { AppComponent } = await import('../../apps/tool-barcode-generator/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'datalens') {
      const { AppComponent } = await import('../../apps/tool-datalens/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'url-shortener') {
      const { AppComponent } = await import('../../apps/tool-urlshortener/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'temp-email') {
      const { AppComponent } = await import('../../apps/tool-temp-email/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'file-converter' || slug === 'image-converter') {
      const { AppComponent } = await import('../../apps/tool-file-converter/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'image-compressor') {
      const { AppComponent } = await import('../../apps/tool-image-compressor/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'color-studio') {
      const [{ AppComponent }, { colorStudioRoutes }] = await Promise.all([
        import('../../apps/tool-color-studio/src/app/app.component'),
        import('../../apps/tool-color-studio/src/app/color-studio.routes'),
      ]);
      return { component: AppComponent, routes: colorStudioRoutes };
    }
    if (slug === 'timezone-converter') {
      const { AppComponent } = await import('../../apps/tool-timezone-converter/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'device-studio') {
      const [{ AppComponent }, { deviceStudioRoutes }] = await Promise.all([
        import('../../apps/tool-device-studio/src/app/app.component'),
        import('../../apps/tool-device-studio/src/app/device-studio.routes'),
      ]);
      return { component: AppComponent, routes: deviceStudioRoutes };
    }
    if (slug === 'background-remover') {
      const [{ AppComponent }, { backgroundRemoverRoutes }] = await Promise.all([
        import('../../apps/tool-background-remover/src/app/app.component'),
        import('../../apps/tool-background-remover/src/routes'),
      ]);
      return { component: AppComponent, routes: backgroundRemoverRoutes };
    }
    if (slug === 'watermark-remover') {
      const [{ AppComponent }, { watermarkRemoverRoutes }] = await Promise.all([
        import('../../apps/tool-watermark-remover/src/app/app.component'),
        import('../../apps/tool-watermark-remover/src/routes'),
      ]);
      return { component: AppComponent, routes: watermarkRemoverRoutes };
    }
    if (
      slug === 'pdf-merge' ||
      slug === 'pdf-split' ||
      slug === 'pdf-compress' ||
      slug === 'pdf-organize' ||
      slug === 'pdf-crop'
    ) {
      const { AppComponent } = await import('../../apps/tool-pdf/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'passport-photo') {
      const { AppComponent } = await import('../../apps/tool-passport-photo/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'photo-metadata') {
      const { AppComponent } = await import('../../apps/tool-photo-metadata/src/app/app.component');
      return { component: AppComponent, routes: [] };
    }
    if (slug === 'audio-converter') {
      const [{ AppComponent }, { audioConverterRoutes }] = await Promise.all([
        import('../../apps/tool-audio-converter/src/app/app.component'),
        import('../../apps/tool-audio-converter/src/routes'),
      ]);
      return { component: AppComponent, routes: audioConverterRoutes };
    }
    if (slug === 'audio-trimmer') {
      const [{ AppComponent }, { audioSuiteRoutes }] = await Promise.all([
        import('../../apps/tool-audio-trimmer/src/app/app.component'),
        import('../../apps/tool-audio-trimmer/src/routes'),
      ]);
      return { component: AppComponent, routes: audioSuiteRoutes };
    }
    if (slug === 'translate-files') {
      const [{ AppComponent }, { translateFilesRoutes }] = await Promise.all([
        import('../../apps/tool-translate-files/src/app/app.component'),
        import('../../apps/tool-translate-files/src/routes'),
      ]);
      return { component: AppComponent, routes: translateFilesRoutes };
    }
    if (slug === 'video-trimmer' || slug === 'gif-maker') {
      const [{ AppComponent }, { videoTrimmerRoutes }] = await Promise.all([
        import('../../apps/tool-video-trimmer/src/app/app.component'),
        import('../../apps/tool-video-trimmer/src/routes'),
      ]);
      return { component: AppComponent, routes: videoTrimmerRoutes };
    }

    const { NotFoundComponent } = await import('./pages/not-found/not-found');
    return { component: NotFoundComponent, routes: [] };
  }
}
