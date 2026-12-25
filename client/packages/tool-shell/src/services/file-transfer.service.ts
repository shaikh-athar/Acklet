// packages/tool-shell/src/services/file-transfer.service.ts
import { Injectable, OnDestroy, signal } from '@angular/core';

export interface HandoffTextPayload {
  readonly kind: 'text' | 'url' | 'code' | 'color';
  readonly value: string;
}

export interface EcosystemHandoffPayload {
  readonly files: File[];
  readonly textOrUrl?: HandoffTextPayload | null;
  readonly sourceTool?: string;
}

@Injectable({
  providedIn: 'root',
})
export class FileTransferService implements OnDestroy {
  /** Pending files transferred across navigation or dropped globally */
  readonly pendingFiles = signal<File[]>([]);
  /** Optional text/url/code/color handoff for text/link-accepting tools */
  readonly pendingTextOrUrl = signal<HandoffTextPayload | null>(null);
  /** Global drag state active across the viewport */
  readonly isGlobalDragging = signal<boolean>(false);

  private readonly tempObjectUrls = new Set<string>();
  private sourceToolSlug: string | undefined;

  private readonly unloadHandler = () => {
    this.clearHandoff();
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
    this.clearHandoff();
  }

  registerTempObjectUrl(url: string): void {
    if (url && url.startsWith('blob:')) {
      this.tempObjectUrls.add(url);
    }
  }

  revokeTempObjectUrls(): void {
    for (const url of this.tempObjectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already-revoked URLs
      }
    }
    this.tempObjectUrls.clear();
  }

  setPendingFiles(files: FileList | File[]): void {
    this.isGlobalDragging.set(false);
    const list = Array.from(files);
    if (list.length > 0) {
      this.pendingFiles.set(list);
    }
  }

  stageHandoff(payload: EcosystemHandoffPayload, urlsToTrack: readonly string[] = []): void {
    this.isGlobalDragging.set(false);
    for (const url of urlsToTrack) {
      this.registerTempObjectUrl(url);
    }
    this.sourceToolSlug = payload.sourceTool;
    if (payload.files.length > 0) {
      this.pendingFiles.set([...payload.files]);
    } else {
      this.pendingFiles.set([]);
    }
    this.pendingTextOrUrl.set(payload.textOrUrl ?? null);
  }

  clearDragging(): void {
    this.isGlobalDragging.set(false);
  }

  consumePendingFiles(): File[] {
    this.isGlobalDragging.set(false);
    const current = this.pendingFiles();
    if (current.length > 0) {
      this.pendingFiles.set([]);
      this.revokeTempObjectUrls();
    }
    return current;
  }

  consumePendingPayload(): EcosystemHandoffPayload | null {
    this.isGlobalDragging.set(false);
    const files = this.consumePendingFiles();
    const textOrUrl = this.pendingTextOrUrl();
    const sourceTool = this.sourceToolSlug;
    this.pendingTextOrUrl.set(null);
    this.sourceToolSlug = undefined;
    if (files.length === 0 && !textOrUrl) {
      return null;
    }
    return { files, textOrUrl, sourceTool };
  }

  consumePendingTextOrUrl(): HandoffTextPayload | null {
    const val = this.pendingTextOrUrl();
    this.pendingTextOrUrl.set(null);
    return val;
  }

  clearHandoff(): void {
    this.isGlobalDragging.set(false);
    this.pendingFiles.set([]);
    this.pendingTextOrUrl.set(null);
    this.sourceToolSlug = undefined;
    this.revokeTempObjectUrls();
  }
}
