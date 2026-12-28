// packages/tool-registry/src/ecosystem/graph.ts
import type { ToolArtifactType, ToolRegistryItem, ToolWorkflowRole } from '../models';
import { getAllTools } from '../tools.manifest';

export interface WorkflowEdge {
  readonly from: string;
  readonly to: string;
  readonly artifactTypes: readonly ToolArtifactType[];
  readonly weight: number;
}

export interface WorkflowNode {
  readonly slug: string;
  readonly tool: ToolRegistryItem;
  readonly roles: readonly ToolWorkflowRole[];
  readonly accepts: readonly ToolArtifactType[];
  readonly produces: readonly ToolArtifactType[];
}

export interface WorkflowGraph {
  readonly nodes: Readonly<Record<string, WorkflowNode>>;
  readonly adjacency: Readonly<Record<string, readonly WorkflowEdge[]>>;
}

export interface WorkflowStepCandidate {
  readonly tool: ToolRegistryItem;
  readonly depth: 1 | 2;
  readonly matchedType: ToolArtifactType;
  readonly specificity: 1 | 2 | 3;
  readonly viaSlug: string | null;
  readonly chain: readonly string[];
  readonly graphScore: number;
}

const RASTER_IMAGE_TYPES = new Set<ToolArtifactType>(['png', 'jpeg', 'webp', 'avif', 'heic', 'gif']);

/**
 * Computes how specifically `producedType` satisfies a candidate tool's `accepts` list:
 * - `3`: Exact tag match (e.g. `video -> video`, `gif -> gif`, `pdf -> pdf`)
 * - `2`: Image family compatibility (`png/jpeg/webp/avif/heic/gif -> image`, or `image -> raster`)
 * - `1`: Generic container fallback (`file-any` accepted by universal handlers)
 * - `0`: Incompatible (returns `false` in `isArtifactTypeCompatible`)
 */
export function getArtifactMatchSpecificity(
  producedType: ToolArtifactType | null | undefined,
  accepts: readonly ToolArtifactType[] | undefined
): 0 | 1 | 2 | 3 {
  if (!producedType || producedType === 'none' || !accepts || accepts.length === 0) {
    return 0;
  }

  const normalizedAccepts = accepts.filter((t) => t !== 'none');
  if (normalizedAccepts.length === 0) return 0;

  if (normalizedAccepts.includes(producedType)) {
    return 3;
  }

  if (RASTER_IMAGE_TYPES.has(producedType) && normalizedAccepts.includes('image')) {
    return 2;
  }

  if (producedType === 'image' && normalizedAccepts.some((t) => RASTER_IMAGE_TYPES.has(t))) {
    return 2;
  }

  if (producedType === 'file-any' && normalizedAccepts.includes('file-any')) {
    return 1;
  }

  return 0;
}

export function isArtifactTypeCompatible(
  producedType: ToolArtifactType | null | undefined,
  accepts: readonly ToolArtifactType[] | undefined
): boolean {
  return getArtifactMatchSpecificity(producedType, accepts) > 0;
}

export function resolveToolSlug(
  rawIdOrSlug: string | null | undefined,
  tools?: readonly ToolRegistryItem[]
): string {
  const clean = (rawIdOrSlug ?? '').trim().toLowerCase();
  if (!clean) return '';

  const pool = tools ?? getAllTools();
  const bySlugOrId = pool.find(
    (t) => t.slug.toLowerCase() === clean || t.id.toLowerCase() === clean
  );
  if (bySlugOrId) return bySlugOrId.slug.toLowerCase();

  // Check common aliases when pool contains canonical tools
  if (clean === 'img-converter') return 'image-converter';
  if (clean === 'img-compressor' || clean === 'imagecompressor') return 'image-compressor';
  if (clean === 'json-formatter' || clean === 'data-lens') return 'datalens';
  if (clean === 'qr') return 'qr-generator';
  if (clean === 'barcode') return 'barcode-generator';
  if (clean === 'urlshortener' || clean === 'short') return 'url-shortener';
  if (clean === 'video-editor' || clean === 'trim-video') return 'video-trimmer';
  if (clean === 'video-to-gif' || clean === 'mp4-to-gif') return 'gif-maker';
  return clean;
}

/**
 * Pure TypeScript builder producing a directed capability graph from tool manifests.
 * An edge `A -> B` exists when `A` produces a type compatible with what `B` accepts.
 */
export function buildWorkflowGraph(tools: readonly ToolRegistryItem[] = getAllTools()): WorkflowGraph {
  const nodes: Record<string, WorkflowNode> = {};
  const adjacency: Record<string, WorkflowEdge[]> = {};

  const activeTools = tools.filter((t) => t.status === 'live' || t.status === 'beta');
  const seenSlugs = new Set<string>();

  for (const tool of activeTools) {
    const slug = tool.slug.toLowerCase();
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const accepts = (tool.capabilities?.accepts ?? []).filter((a) => a !== 'none');
    const produces = (tool.capabilities?.produces ?? []).filter((p) => p !== 'none');
    const roles = tool.capabilities?.workflowRole ?? ['transform'];

    nodes[slug] = {
      slug,
      tool,
      roles,
      accepts,
      produces,
    };
    adjacency[slug] = [];
  }

  const allNodes = Object.values(nodes);
  for (const fromNode of allNodes) {
    if (fromNode.produces.length === 0) continue;

    for (const toNode of allNodes) {
      if (fromNode.slug === toNode.slug) continue;
      if (toNode.accepts.length === 0) continue;

      const matchingTypes = new Set<ToolArtifactType>();
      let bestSpec: 0 | 1 | 2 | 3 = 0;

      for (const produced of fromNode.produces) {
        const spec = getArtifactMatchSpecificity(produced, toNode.accepts);
        if (spec > 0) {
          matchingTypes.add(produced);
          if (spec > bestSpec) bestSpec = spec;
        }
      }

      if (matchingTypes.size > 0 && bestSpec > 0) {
        adjacency[fromNode.slug].push({
          from: fromNode.slug,
          to: toNode.slug,
          artifactTypes: Array.from(matchingTypes),
          weight: bestSpec,
        });
      }
    }
  }

  return { nodes, adjacency };
}

/**
 * Returns ranked valid next tools for `(fromToolId, outputType)` with cycle detection,
 * never returning the current tool, and supporting chains `A -> B -> C` up to depth `2`.
 */
export function getNextWorkflowSteps(
  fromToolId: string,
  outputType: ToolArtifactType,
  graph: WorkflowGraph,
  options?: { maxDepth?: 1 | 2 }
): WorkflowStepCandidate[] {
  if (!outputType || outputType === 'none') return [];

  const allNodeTools = Object.values(graph.nodes).map((n) => n.tool);
  const startSlug = resolveToolSlug(fromToolId, allNodeTools);
  const startNode = graph.nodes[startSlug];
  if (!startNode) return [];

  const maxDepth = options?.maxDepth ?? 2;
  const bestByTarget = new Map<string, WorkflowStepCandidate>();
  const visited = new Set<string>([startSlug]);

  const directEdges = graph.adjacency[startSlug] ?? [];
  const depth1Nodes: Array<{ slug: string; spec: 1 | 2 | 3; viaScore: number }> = [];

  for (const edge of directEdges) {
    const targetNode = graph.nodes[edge.to];
    if (!targetNode) continue;

    const spec = getArtifactMatchSpecificity(outputType, targetNode.accepts);
    if (spec === 0) continue;

    const roleBonus =
      startNode.roles.includes('source') && targetNode.roles.includes('transform')
        ? 6
        : targetNode.roles.includes('sink')
          ? 4
          : 0;

    const graphScore = spec * 20 + 40 + roleBonus;
    bestByTarget.set(edge.to, {
      tool: targetNode.tool,
      depth: 1,
      matchedType: outputType,
      specificity: spec,
      viaSlug: null,
      chain: [startSlug, edge.to],
      graphScore,
    });
    depth1Nodes.push({ slug: edge.to, spec, viaScore: graphScore });
  }

  // Depth-2 chains: startSlug -> B -> C (useful 2-step continuations, cycle-safe)
  if (maxDepth >= 2) {
    for (const hop1 of depth1Nodes) {
      const hop1Visited = new Set<string>(visited);
      hop1Visited.add(hop1.slug);

      const secondEdges = graph.adjacency[hop1.slug] ?? [];
      for (const edge2 of secondEdges) {
        if (hop1Visited.has(edge2.to)) continue; // Prevent A -> B -> A and self-loops
        const targetNode = graph.nodes[edge2.to];
        if (!targetNode) continue;

        // Only include depth-2 candidates that can also accept the current output type cleanly,
        // or keep downstream sinks reachable through hop1 without violating type compatibility
        const directAcceptSpec = getArtifactMatchSpecificity(outputType, targetNode.accepts);
        if (directAcceptSpec === 0) continue;

        const candidateScore = directAcceptSpec * 12 + 18 + Math.min(8, edge2.weight * 2);
        const existing = bestByTarget.get(edge2.to);
        if (!existing || (existing.depth === 2 && candidateScore > existing.graphScore)) {
          bestByTarget.set(edge2.to, {
            tool: targetNode.tool,
            depth: 2,
            matchedType: outputType,
            specificity: directAcceptSpec,
            viaSlug: hop1.slug,
            chain: [startSlug, hop1.slug, edge2.to],
            graphScore: candidateScore,
          });
        }
      }
    }
  }

  return Array.from(bestByTarget.values()).sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    if (b.graphScore !== a.graphScore) return b.graphScore - a.graphScore;
    return (a.tool.order ?? 99) - (b.tool.order ?? 99);
  });
}

export interface GroupedRelatedTools {
  readonly source: ToolRegistryItem[];
  readonly transform: ToolRegistryItem[];
  readonly sink: ToolRegistryItem[];
}

/**
 * Lists all direct valid next tools in the graph for `toolId`,
 * grouped by their primary `workflowRole` (`source`, `transform`, `sink`).
 */
export function groupWorkflowTargetsByRole(
  toolId: string,
  graph: WorkflowGraph
): GroupedRelatedTools {
  const result: GroupedRelatedTools = { source: [], transform: [], sink: [] };
  const allNodeTools = Object.values(graph.nodes).map((n) => n.tool);
  const slug = resolveToolSlug(toolId, allNodeTools);
  const node = graph.nodes[slug];
  if (!node) return result;

  const edges = graph.adjacency[slug] ?? [];
  const seen = new Set<string>([slug]);

  for (const edge of edges) {
    if (seen.has(edge.to)) continue;
    const targetNode = graph.nodes[edge.to];
    if (!targetNode) continue;
    seen.add(edge.to);

    const roles = targetNode.roles;
    // Place in the highest-signal downstream role bucket (never duplicating across sections)
    if (roles.includes('transform')) {
      result.transform.push(targetNode.tool);
    } else if (roles.includes('sink')) {
      result.sink.push(targetNode.tool);
    } else if (roles.includes('source')) {
      result.source.push(targetNode.tool);
    }
  }

  const byOrder = (a: ToolRegistryItem, b: ToolRegistryItem) =>
    (a.order ?? 99) - (b.order ?? 99);
  result.source.sort(byOrder);
  result.transform.sort(byOrder);
  result.sink.sort(byOrder);
  return result;
}
