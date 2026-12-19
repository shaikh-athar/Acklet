// apps/tool-pdf/src/app/app.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ErrorHandler,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { resolveToolSlugFromPath, getToolUrl, resolveActiveOperationFromLocation, applyOperationSeoTags } from '@acklet/shared';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { FileTransferService, ToolAdService } from '@acklet/tool-shell';
import { PDF_AD_CONFIG, PdfToolId } from '../config/pdf-tools.config';
import { PdfMergePageComponent } from '../pages/pdf-merge-page.component';
import { PdfSplitPageComponent } from '../pages/pdf-split-page.component';
import { PdfCompressPageComponent } from '../pages/pdf-compress-page.component';
import { PdfOrganizePageComponent } from '../pages/pdf-organize-page.component';
import { PdfCropPageComponent } from '../pages/pdf-crop-page.component';
import {
  PdfBoundaryErrorHandler,
  PdfToolErrorService
} from '../components/pdf-error-boundary.component';

const TRANSFER_READY_EVENT = 'ACKLET_PDF_READY';
const TRANSFER_PAYLOAD_EVENT = 'ACKLET_PDF_HANDOFF';

function isTrustedAckletOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === 'acklet.com' ||
      host.endsWith('.acklet.com')
    );
  } catch {
    return false;
  }
}

/**
 * Resolves which independent PDF tool owns the current subdomain/path.
 */
export function resolveActivePdfToolId(
  hostname = typeof window !== 'undefined' ? window.location.hostname : '',
  pathname = typeof window !== 'undefined' ? window.location.pathname : '',
  search = typeof window !== 'undefined' ? window.location.search : ''
): PdfToolId {
  const pathSlug = resolveToolSlugFromPath(pathname);
  if (pathSlug === 'pdf-merge' || pathSlug === 'pdf-split' || pathSlug === 'pdf-compress' || pathSlug === 'pdf-organize' || pathSlug === 'pdf-crop') {
    return pathSlug;
  }

  const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '');
  if (normalizedPath.includes('split-pdf') || normalizedPath.includes('pdf-split')) {
    return 'pdf-split';
  }
  if (normalizedPath.includes('compress-pdf') || normalizedPath.includes('pdf-compress')) {
    return 'pdf-compress';
  }
  if (normalizedPath.includes('organize-pdf') || normalizedPath.includes('pdf-organize')) {
    return 'pdf-organize';
  }
  if (normalizedPath.includes('crop-pdf') || normalizedPath.includes('pdf-crop')) {
    return 'pdf-crop';
  }
  if (normalizedPath.includes('merge-pdf') || normalizedPath.includes('pdf-merge')) {
    return 'pdf-merge';
  }

  // Legacy hostname support for unit tests / transition checks
  const hostPrefix = hostname.toLowerCase().split('.')[0];
  if (hostPrefix === 'pdf-split' || hostPrefix === 'pdf-compress' || hostPrefix === 'pdf-merge' || hostPrefix === 'pdf-organize' || hostPrefix === 'pdf-crop') {
    return hostPrefix;
  }

  const queryTool = new URLSearchParams(search).get('tool')?.toLowerCase();
  if (queryTool === 'pdf-split') return 'pdf-split';
  if (queryTool === 'pdf-compress') return 'pdf-compress';
  if (queryTool === 'pdf-organize') return 'pdf-organize';
  if (queryTool === 'pdf-crop') return 'pdf-crop';
  return 'pdf-merge';
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    PdfMergePageComponent,
    PdfSplitPageComponent,
    PdfCompressPageComponent,
    PdfOrganizePageComponent,
    PdfCropPageComponent
  ],
  providers: [
    PdfToolErrorService,
    { provide: ErrorHandler, useClass: PdfBoundaryErrorHandler }
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (activeToolId() === 'pdf-split') {
      <app-pdf-split-page #splitPage (openToolWithFile)="onOpenToolWithFile($event.toolId, $event.file)" />
    } @else if (activeToolId() === 'pdf-compress') {
      <app-pdf-compress-page #compressPage (openToolWithFile)="onOpenToolWithFile($event.toolId, $event.file)" />
    } @else if (activeToolId() === 'pdf-organize') {
      <app-pdf-organize-page #organizePage (openToolWithFile)="onOpenToolWithFile($event.toolId, $event.file)" />
    } @else if (activeToolId() === 'pdf-crop') {
      <app-pdf-crop-page #cropPage (openToolWithFile)="onOpenToolWithFile($event.toolId, $event.file)" />
    } @else {
      <app-pdf-merge-page #mergePage (openToolWithFile)="onOpenToolWithFile($event.toolId, $event.file)" />
    }
  `
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly titleService = inject(Title);
  private readonly adService = inject(ToolAdService);
  private readonly fileTransfer = inject(FileTransferService);

  private readonly mergePage = viewChild<PdfMergePageComponent>('mergePage');
  private readonly splitPage = viewChild<PdfSplitPageComponent>('splitPage');
  private readonly compressPage = viewChild<PdfCompressPageComponent>('compressPage');
  private readonly organizePage = viewChild<PdfOrganizePageComponent>('organizePage');
  private readonly cropPage = viewChild<PdfCropPageComponent>('cropPage');

  private readonly routeOverrideToolId = signal<PdfToolId | null>(null);
  private readonly pendingWindowTransfer = new Map<Window, { file: File; targetOrigin: string }>();

  readonly activeToolId = computed<PdfToolId>(() =>
    this.routeOverrideToolId() ?? resolveActivePdfToolId()
  );
  readonly manifest = computed<ToolRegistryItem>(() => TOOL_REGISTRY[this.activeToolId()]);

  private readonly onWindowMessage = (event: MessageEvent): void => {
    if (!event.data || typeof event.data !== 'object') return;
    if (!isTrustedAckletOrigin(event.origin)) return;

    const type = (event.data as { type?: string }).type;
    if (type === TRANSFER_READY_EVENT && event.source) {
      const targetWin = event.source as Window;
      const entry = this.pendingWindowTransfer.get(targetWin);
      if (entry) {
        this.pendingWindowTransfer.delete(targetWin);
        void entry.file.arrayBuffer().then(buf => {
          targetWin.postMessage(
            {
              type: TRANSFER_PAYLOAD_EVENT,
              name: entry.file.name,
              bytes: new Uint8Array(buf)
            },
            entry.targetOrigin
          );
        });
      }
      return;
    }

    if (type === TRANSFER_PAYLOAD_EVENT) {
      const payload = event.data as { name?: string; bytes?: Uint8Array };
      if (payload.name && payload.bytes) {
        const copy = new Uint8Array(payload.bytes);
        const transferred = new File([copy], payload.name, { type: 'application/pdf' });
        this.fileTransfer.setPendingFiles([transferred]);
        this.mergePage()?.consumeTransferredFiles();
        this.splitPage()?.consumeTransferredFiles();
        this.compressPage()?.consumeTransferredFiles();
        this.organizePage()?.consumeTransferredFiles();
        this.cropPage()?.consumeTransferredFiles();
      }
    }
  };

  constructor() {
    this.adService.setConfig(PDF_AD_CONFIG);
    this.syncDocumentTitle();
  }

  ngOnInit(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('message', this.onWindowMessage);

    // Notify opener window if this tab was launched from another PDF tool for session-only RAM handoff
    if (window.opener && window.opener !== window) {
      try {
        window.opener.postMessage({ type: TRANSFER_READY_EVENT }, '*');
      } catch {
        // Ignore cross-window notification failures
      }
    }
  }

  ngOnDestroy(): void {
    this.pendingWindowTransfer.clear();
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.onWindowMessage);
    }
  }

  onOpenToolWithFile(toolId: PdfToolId, file: File): void {
    this.fileTransfer.setPendingFiles([file]);

    if (typeof window !== 'undefined') {
      const targetUrl = getToolUrl(toolId);
      const targetOrigin = new URL(targetUrl).origin;
      const currentOrigin = window.location.origin;

      // Cross-subdomain: open tool tab and hand over bytes purely in RAM via postMessage
      if (targetOrigin !== currentOrigin && typeof window.open === 'function') {
        const child = window.open(targetUrl, '_blank');
        if (child) {
          this.pendingWindowTransfer.set(child, { file, targetOrigin });
          return;
        }
      }

      // Same-origin tools host navigation (/pdf-merge -> /pdf-split)
      if (typeof window.history?.pushState === 'function') {
        window.history.pushState({}, '', `/${toolId}`);
      }
    }

    this.routeOverrideToolId.set(toolId);
    this.syncDocumentTitle();
  }

  private syncDocumentTitle(): void {
    const activeOp = resolveActiveOperationFromLocation();
    if (activeOp && activeOp.toolSlug === this.activeToolId()) {
      applyOperationSeoTags(activeOp);
      return;
    }
    const title = this.manifest().seo?.title || `${this.manifest().name} | Acklet`;
    this.titleService.setTitle(title);
  }
}
