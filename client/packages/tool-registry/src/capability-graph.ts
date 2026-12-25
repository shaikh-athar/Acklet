// packages/tool-registry/src/capability-graph.ts
import type { ToolArtifactType, ToolRegistryItem } from './models';
import { TOOL_REGISTRY, getAllTools } from './tools.manifest';
import { isArtifactTypeCompatible } from './ecosystem/graph';

export interface CandidateToolsContext {
  /** Current tool id, slug, or alias to exclude from suggestions. */
  currentToolId?: string | null;
  /** Tool ids, slugs, or aliases dismissed by the user in this session. */
  dismissedToolIds?: ReadonlySet<string> | readonly string[];
  /** Optional tool list override for testing; defaults to getAllTools(). */
  tools?: readonly ToolRegistryItem[];
}

function addResolvedIdentifiers(
  rawIdentifier: string | null | undefined,
  pool: readonly ToolRegistryItem[],
  excluded: Set<string>
): void {
  const normalized = rawIdentifier?.trim().toLowerCase();
  if (!normalized) return;
  excluded.add(normalized);

  const registryMatch = TOOL_REGISTRY[normalized];
  if (registryMatch) {
    excluded.add(registryMatch.id.toLowerCase());
    excluded.add(registryMatch.slug.toLowerCase());
  }

  for (const tool of pool) {
    if (
      tool.id.toLowerCase() === normalized ||
      tool.slug.toLowerCase() === normalized
    ) {
      excluded.add(tool.id.toLowerCase());
      excluded.add(tool.slug.toLowerCase());
    }
  }
}

/**
 * Computes candidate next-step tools at runtime purely from typed manifest
 * capabilities (`accepts` matching `producedType`), excluding the current tool,
 * non-active tools, and any tools dismissed in the active session.
 */
export function getCandidateTools(
  producedType: ToolArtifactType,
  context: CandidateToolsContext = {}
): ToolRegistryItem[] {
  if (!producedType || producedType === 'none') {
    return [];
  }

  const pool = context.tools ?? getAllTools();
  const excluded = new Set<string>();

  addResolvedIdentifiers(context.currentToolId, pool, excluded);
  if (context.dismissedToolIds) {
    for (const dismissed of context.dismissedToolIds) {
      addResolvedIdentifiers(dismissed, pool, excluded);
    }
  }

  const seenIds = new Set<string>();
  const candidates: ToolRegistryItem[] = [];

  for (const tool of pool) {
    if (tool.status !== 'live' && tool.status !== 'beta') {
      continue;
    }

    const idLower = tool.id.toLowerCase();
    const slugLower = tool.slug.toLowerCase();
    if (excluded.has(idLower) || excluded.has(slugLower) || seenIds.has(idLower)) {
      continue;
    }

    if (isArtifactTypeCompatible(producedType, tool.capabilities?.accepts)) {
      seenIds.add(idLower);
      candidates.push(tool);
    }
  }

  return candidates;
}
