// packages/tool-shell/src/services/ecosystem-session.service.ts
import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import {
  buildCombinationKey,
  buildTransitionKey,
  buildWorkflowGraph,
  getAllTools,
  groupWorkflowTargetsByRole,
  rankSuggestions,
  resolveToolSlug,
  type EcosystemSessionSignals,
  type GroupedRelatedTools,
  type RankedEcosystemSuggestion,
  type ToolArtifactType,
  type ToolRegistryItem,
  type WorkflowGraph,
} from '@acklet/tool-registry';
import { ToolEventService, type ToolLifecycleEvent } from './tool-event.service';

export interface SessionVisitRecord {
  readonly toolId: string;
  readonly operation: string;
  readonly inputType?: string;
  readonly outputType?: ToolArtifactType;
  readonly timestamp: number;
}

const MAX_VISIT_RECORDS = 200;

/**
 * Purely in-memory ecosystem session collector & suggestion coordinator.
 *
 * Privacy & storage guarantees:
 * - Zero `localStorage` and zero `sessionStorage` access.
 * - Never records file contents, filenames, or personal text; only tool ids,
 *   operation names, artifact type tags, and per-session transition counts.
 * - Automatically clears all records and file references when the tab closes.
 */
@Injectable({
  providedIn: 'root',
})
export class EcosystemSessionService implements OnDestroy {
  private readonly toolEvents = inject(ToolEventService);
  private readonly subscription: Subscription;

  readonly graph: WorkflowGraph = buildWorkflowGraph(getAllTools());

  private readonly visitsSignal = signal<SessionVisitRecord[]>([]);
  private readonly combinationCountsSignal = signal<Record<string, number>>({});
  private readonly transitionCountsSignal = signal<Record<string, number>>({});
  private readonly dismissedKeysSignal = signal<Set<string>>(new Set());

  /** Strictly metadata per tool (no filenames/bytes). */
  private readonly latestMetaByTool = new Map<
    string,
    { operation: string; inputType: string; outputType: ToolArtifactType }
  >();
  /** Ephemeral in-memory File reference strictly for active-session "Try it" handoff. */
  private readonly latestOutputFileByTool = new Map<string, File>();

  readonly visits = this.visitsSignal.asReadonly();
  readonly combinationCounts = this.combinationCountsSignal.asReadonly();
  readonly transitionCounts = this.transitionCountsSignal.asReadonly();
  readonly dismissedCount = computed(() => this.dismissedKeysSignal().size);

  readonly signalsSnapshot = computed<EcosystemSessionSignals>(() => ({
    transitionCounts: this.transitionCountsSignal(),
    combinationCounts: this.combinationCountsSignal(),
  }));

  private readonly unloadHandler = () => {
    this.clearSession();
  };

  constructor() {
    this.subscription = this.toolEvents.events$.subscribe((ev) => this.handleEvent(ev));
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.unloadHandler);
      window.addEventListener('pagehide', this.unloadHandler);
    }
  }

  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.unloadHandler);
      window.removeEventListener('pagehide', this.unloadHandler);
    }
    this.clearSession();
  }

  getRankedSuggestions(
    currentToolId: string,
    outputType: ToolArtifactType,
    operation?: string | null,
    tools?: readonly ToolRegistryItem[]
  ): RankedEcosystemSuggestion[] {
    const graph = tools ? buildWorkflowGraph(tools) : this.graph;
    const allTools = Object.values(graph.nodes).map((n) => n.tool);
    const currentSlug = resolveToolSlug(currentToolId, allTools);
    const resolvedOp =
      (operation ?? this.latestMetaByTool.get(currentSlug)?.operation ?? '*').trim() || '*';

    const dismissedForCurrent = new Set<string>();
    const dismissed = this.dismissedKeysSignal();
    const prefix = `${currentSlug}->`;
    for (const key of dismissed) {
      if (key.startsWith(prefix)) {
        dismissedForCurrent.add(key.slice(prefix.length));
      }
    }

    return rankSuggestions(
      {
        currentToolId: currentSlug,
        currentOperation: resolvedOp,
        currentOutputType: outputType,
        dismissedToolIds: dismissedForCurrent,
        maxResults: 2,
      },
      graph,
      this.signalsSnapshot()
    );
  }

  getGroupedRelatedTools(
    toolId: string,
    tools?: readonly ToolRegistryItem[]
  ): GroupedRelatedTools {
    const graph = tools ? buildWorkflowGraph(tools) : this.graph;
    return groupWorkflowTargetsByRole(toolId, graph);
  }

  recordTryItTransition(
    fromToolId: string,
    operation: string | null | undefined,
    toToolId: string
  ): void {
    const fromSlug = resolveToolSlug(fromToolId);
    const toSlug = resolveToolSlug(toToolId);
    if (!fromSlug || !toSlug || fromSlug === toSlug) return;

    const op = (operation ?? this.latestMetaByTool.get(fromSlug)?.operation ?? '*').trim() || '*';
    const key = buildTransitionKey(fromSlug, op, toSlug);
    this.transitionCountsSignal.update((prev) => ({
      ...prev,
      [key]: (prev[key] ?? 0) + 1,
    }));
  }

  dismissSuggestion(fromToolId: string, toToolId: string): void {
    const fromSlug = resolveToolSlug(fromToolId);
    const toSlug = resolveToolSlug(toToolId);
    if (!fromSlug || !toSlug) return;

    const key = `${fromSlug}->${toSlug}`;
    this.dismissedKeysSignal.update((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }

  isDismissed(fromToolId: string, toToolId: string): boolean {
    const fromSlug = resolveToolSlug(fromToolId);
    const toSlug = resolveToolSlug(toToolId);
    return this.dismissedKeysSignal().has(`${fromSlug}->${toSlug}`);
  }

  getLatestOutputFile(toolId: string): File | null {
    return this.latestOutputFileByTool.get(resolveToolSlug(toolId)) ?? null;
  }

  clearSession(): void {
    this.visitsSignal.set([]);
    this.combinationCountsSignal.set({});
    this.transitionCountsSignal.set({});
    this.dismissedKeysSignal.set(new Set());
    this.latestMetaByTool.clear();
    this.latestOutputFileByTool.clear();
  }

  private handleEvent(event: ToolLifecycleEvent): void {
    const toolSlug = resolveToolSlug(event.toolId);
    if (!toolSlug) return;

    if (event.name === 'file-loaded') {
      const inType = normalizeArtifactTag(event.payload.type);
      this.visitsSignal.update((list) =>
        list
          .concat({
            toolId: toolSlug,
            operation: 'load',
            inputType: inType,
            timestamp: event.timestamp,
          })
          .slice(-MAX_VISIT_RECORDS)
      );
      this.latestMetaByTool.set(toolSlug, {
        operation: 'load',
        inputType: inType,
        outputType: 'none',
      });
      return;
    }

    if (event.name === 'operation-completed') {
      const operation = (event.payload['operation-name'] || 'process').trim().toLowerCase();
      const inputType = normalizeArtifactTag(event.payload['input-type']);
      const outputType = normalizeArtifactTag(event.payload['output-type']);

      this.visitsSignal.update((list) =>
        list
          .concat({
            toolId: toolSlug,
            operation,
            inputType,
            outputType,
            timestamp: event.timestamp,
          })
          .slice(-MAX_VISIT_RECORDS)
      );

      const combKey = buildCombinationKey(toolSlug, operation, outputType);
      this.combinationCountsSignal.update((prev) => ({
        ...prev,
        [combKey]: (prev[combKey] ?? 0) + 1,
      }));

      this.latestMetaByTool.set(toolSlug, { operation, inputType, outputType });
      return;
    }

    if (event.name === 'output-ready') {
      const fileRef = event.payload['output-file-reference'];
      if (fileRef instanceof File) {
        this.latestOutputFileByTool.set(toolSlug, fileRef);
      }
    }
  }
}

export function normalizeArtifactTag(rawMimeOrTag: string | null | undefined): ToolArtifactType {
  const val = (rawMimeOrTag ?? '').trim().toLowerCase();
  if (!val) return 'file-any';
  if (val === 'image/gif' || val === 'gif') return 'gif';
  if (val === 'image/png' || val === 'png') return 'png';
  if (val === 'image/jpeg' || val === 'image/jpg' || val === 'jpeg' || val === 'jpg') return 'jpeg';
  if (val === 'image/webp' || val === 'webp') return 'webp';
  if (val === 'image/avif' || val === 'avif') return 'avif';
  if (val === 'image/heic' || val === 'heic') return 'heic';
  if (val.startsWith('image/') || val === 'image') return 'image';
  if (val.startsWith('video/') || val === 'video' || val === 'mp4' || val === 'webm' || val === 'mov') return 'video';
  if (val.startsWith('audio/') || val === 'audio' || val === 'mp3' || val === 'm4a' || val === 'wav' || val === 'ogg' || val === 'flac') return 'audio';
  if (val === 'application/pdf' || val === 'pdf') return 'pdf';
  if (val === 'url') return 'url';
  if (val === 'color') return 'color';
  if (val === 'clipboard-item') return 'clipboard-item';
  if (val === 'code' || val === 'application/json' || val === 'text/css' || val === 'json' || val === 'yaml' || val === 'xml') return 'code';
  if (val.startsWith('text/') || val === 'text') return 'text';
  if (val === 'none') return 'none';
  return 'file-any';
}
