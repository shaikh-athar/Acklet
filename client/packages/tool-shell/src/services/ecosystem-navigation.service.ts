// packages/tool-shell/src/services/ecosystem-navigation.service.ts
import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import { getToolUrl } from '@acklet/shared';

export interface EcosystemRedirectOrigin {
  readonly frameId: string;
  readonly sourceToolId: string;
  readonly sourceToolName: string;
  readonly originUrl: string;
}

export interface EcosystemNavigateOptions {
  readonly originToolId?: string;
  readonly originToolName?: string;
  readonly originUrl?: string;
}

export type SpaNavigateHandler = (
  targetPath: string,
  options?: EcosystemNavigateOptions
) => boolean;

export type SpaReturnHandler = () => boolean;

/**
 * Coordinates in-memory SPA tool switching and redirect history when hosted
 * by ToolsSpaHostComponent so in-memory File handoffs, session telemetry,
 * and source Output screens persist across tool redirects and Back navigation
 * without localStorage or sessionStorage.
 */
@Injectable({
  providedIn: 'root',
})
export class EcosystemNavigationService implements OnDestroy {
  readonly hasSpaHost = signal<boolean>(false);
  /** True while SPA host suspends an output tool view during a forward "Try it" redirect. */
  readonly isSuspendingTransition = signal<boolean>(false);

  private readonly historySignal = signal<EcosystemRedirectOrigin[]>([]);
  readonly redirectHistory = this.historySignal.asReadonly();
  readonly latestOrigin = computed<EcosystemRedirectOrigin | null>(() => {
    const list = this.historySignal();
    return list.length > 0 ? list[list.length - 1] : null;
  });
  readonly canReturn = computed<boolean>(() => this.historySignal().length > 0);

  private handler: SpaNavigateHandler | null = null;
  private returnHandler: SpaReturnHandler | null = null;

  private readonly unloadHandler = () => {
    this.clearHistory();
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.unloadHandler);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.unloadHandler);
    }
    this.clearHistory();
  }

  registerHostHandler(fn: SpaNavigateHandler, returnFn?: SpaReturnHandler): () => void {
    this.handler = fn;
    this.returnHandler = returnFn ?? null;
    this.hasSpaHost.set(true);
    return () => {
      if (this.handler === fn) {
        this.handler = null;
        this.returnHandler = null;
        this.hasSpaHost.set(false);
      }
    };
  }

  pushOrigin(origin: EcosystemRedirectOrigin): void {
    if (!origin.frameId) return;
    this.historySignal.update((prev) => {
      const existingIdx = prev.findIndex((item) => item.frameId === origin.frameId);
      const base = existingIdx >= 0 ? prev.slice(0, existingIdx) : prev;
      return [...base, origin];
    });
  }

  syncToFrameId(frameId: string | null): void {
    if (!frameId) {
      if (this.historySignal().length > 0) {
        this.historySignal.set([]);
      }
      return;
    }
    this.historySignal.update((prev) => {
      const idx = prev.findIndex((item) => item.frameId === frameId);
      return idx >= 0 ? prev.slice(0, idx) : prev;
    });
  }

  clearHistory(): void {
    this.historySignal.set([]);
    this.isSuspendingTransition.set(false);
  }

  /**
   * Navigates back to the preserved previous Output frame where the user
   * started the ecosystem redirect.
   */
  returnToOrigin(): boolean {
    if (this.historySignal().length === 0) return false;
    if (this.returnHandler && this.returnHandler()) {
      return true;
    }
    if (typeof window !== 'undefined') {
      window.history.back();
      return true;
    }
    return false;
  }

  /**
   * Navigates to `targetSlugOrPath` in-app when SPA host is active,
   * falling back cleanly to external URL assignment otherwise.
   */
  navigateToTool(
    targetSlugOrPath: string,
    fullUrlFallback?: string,
    options?: EcosystemNavigateOptions
  ): boolean {
    const cleanPath = targetSlugOrPath.startsWith('/')
      ? targetSlugOrPath
      : `/${targetSlugOrPath.replace(/^\/+/, '')}`;

    if (this.handler && this.handler(cleanPath, options)) {
      return true;
    }

    if (typeof window !== 'undefined') {
      const targetUrl = fullUrlFallback ?? getToolUrl(targetSlugOrPath.replace(/^\/+/, ''));
      window.location.assign(targetUrl);
    }
    return false;
  }
}
