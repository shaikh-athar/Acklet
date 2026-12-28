// packages/tool-shell/src/services/navbar-open-in.service.ts
import { Injectable, Signal, computed, signal } from '@angular/core';

export type NavbarOpenInActionState = 'idle' | 'preparing' | 'uploading' | 'ready_to_launch' | 'opening' | 'opened' | 'failed';

export interface NavbarOpenInPlatformItem {
  id: string;
  provider: string;
  label: string;
  iconKey: string;
  configured: boolean;
  state: NavbarOpenInActionState;
  progress: number;
  errorMessage?: string;
}

export interface NavbarOpenInContext {
  selectedFileName: string | null;
  selectedFormat: string | null;
  platforms: NavbarOpenInPlatformItem[];
  emptyNote: string | null;
  pendingConsentAppId: string | null;
  consentMessage: string;
  onSelectPlatform: (appId: string) => void;
  onConfirmConsent: () => void;
  onCancelConsent: () => void;
  onDownloadSelected: () => void;
}

/**
 * Optional topbar action context for tools that expose a Navbar "Open in" control
 * bound to the currently selected output file. Tools that do not register a context
 * leave the topbar completely unchanged.
 */
@Injectable({ providedIn: 'root' })
export class TsNavbarOpenInService {
  private readonly staticContext = signal<NavbarOpenInContext | null>(null);
  private readonly sourceSignal = signal<Signal<NavbarOpenInContext | null> | null>(null);

  readonly context = computed<NavbarOpenInContext | null>(() => {
    const src = this.sourceSignal();
    return src ? src() : this.staticContext();
  });

  setContext(ctx: NavbarOpenInContext | null): void {
    this.sourceSignal.set(null);
    this.staticContext.set(ctx);
  }

  setContextSource(src: Signal<NavbarOpenInContext | null>): void {
    this.sourceSignal.set(src);
  }

  clear(): void {
    this.sourceSignal.set(null);
    this.staticContext.set(null);
  }
}
