// packages/tool-registry/src/ecosystem/ranking.ts
import type { ToolArtifactType, ToolRegistryItem } from '../models';
import { ECOSYSTEM_RANKING_WEIGHTS, TOOL_POPULARITY_PRIORS } from './config';
import {
  getArtifactMatchSpecificity,
  getNextWorkflowSteps,
  resolveToolSlug,
  type WorkflowGraph,
} from './graph';

export interface EcosystemSessionSignals {
  /** Key: `${fromToolId}::${operation}::${toToolId}` -> count */
  readonly transitionCounts: Readonly<Record<string, number>>;
  /** Key: `${toolId}::${operation}::${outputType}` -> count */
  readonly combinationCounts: Readonly<Record<string, number>>;
}

export interface EcosystemRankingContext {
  readonly currentToolId: string;
  readonly currentOperation?: string | null;
  readonly currentOutputType: ToolArtifactType;
  readonly dismissedToolIds?: ReadonlySet<string> | readonly string[];
  readonly maxResults?: number;
}

export interface EcosystemRankBreakdown {
  readonly typeFitScore: number;
  readonly workflowFitScore: number;
  readonly sessionFrequencyScore: number;
  readonly popularityPriorScore: number;
  readonly hintCategory: string;
  readonly totalScore: number;
}

export interface RankedEcosystemSuggestion {
  readonly tool: ToolRegistryItem;
  readonly reason: string;
  readonly hintCategory: string;
  readonly matchedType: ToolArtifactType;
  readonly chain: readonly string[];
  readonly depth: 1 | 2;
  readonly breakdown: EcosystemRankBreakdown;
}

export function buildTransitionKey(
  fromToolId: string,
  operation: string,
  toToolId: string
): string {
  return `${fromToolId.trim().toLowerCase()}::${(operation || '*').trim().toLowerCase()}::${toToolId.trim().toLowerCase()}`;
}

export function buildCombinationKey(
  toolId: string,
  operation: string,
  outputType: ToolArtifactType
): string {
  return `${toolId.trim().toLowerCase()}::${(operation || '*').trim().toLowerCase()}::${outputType.trim().toLowerCase()}`;
}

/**
 * Classifies a candidate tool's `sourceHints` category cleanly so row selection
 * avoids showing two suggestions with the same `sourceHints` category in one row.
 */
export function getSourceHintCategory(tool: ToolRegistryItem): string {
  const hint = (tool.capabilities?.sourceHints?.[0] ?? '').toLowerCase();
  if (hint.startsWith('compress') || hint.includes('compress') || hint.includes('size')) {
    return 'compress';
  }
  if (hint.startsWith('convert') || hint.includes('convert')) {
    return 'convert';
  }
  if (hint.startsWith('extract') || hint.includes('extract') || hint.includes('split')) {
    return 'extract';
  }
  if (hint.startsWith('share') || hint.includes('share') || hint.includes('send')) {
    return 'share';
  }
  if (hint.startsWith('generate') || hint.includes('generate') || hint.includes('qr')) {
    return 'generate';
  }
  if (hint.startsWith('inspect') || hint.includes('inspect') || hint.includes('exif')) {
    return 'inspect';
  }
  if (hint.startsWith('edit') || hint.includes('crop') || hint.includes('remove') || hint.includes('trim')) {
    return 'edit';
  }
  return tool.capabilities?.intent ?? tool.categorySlug ?? 'other';
}

export function getPopularityPrior(slug: string, customPriors = TOOL_POPULARITY_PRIORS): number {
  const prior = customPriors[slug.toLowerCase()];
  if (typeof prior !== 'number' || !Number.isFinite(prior)) return 0.35;
  return Math.max(0, Math.min(1, prior));
}

function getTransitionCount(
  signals: EcosystemSessionSignals,
  fromSlug: string,
  operation: string,
  toSlug: string
): number {
  const exactOp = signals.transitionCounts[buildTransitionKey(fromSlug, operation, toSlug)] ?? 0;
  if (exactOp > 0) return exactOp;

  // Also sum across operations from `fromSlug -> toSlug` if exact operation differs
  let total = 0;
  const prefix = `${fromSlug}::`;
  const suffix = `::${toSlug}`;
  for (const [k, count] of Object.entries(signals.transitionCounts)) {
    if (k.startsWith(prefix) && k.endsWith(suffix)) {
      total += count;
    }
  }
  return total;
}

/**
 * Pure deterministic ranking function evaluated in strict priority order:
 * 1. Type fit (required: candidate `accepts` must accept `currentOutputType`)
 * 2. Workflow fit (direct graph edge > depth-2 continuation + role progression)
 * 3. Session frequency (user's live session `(tool, operation) -> candidate` count)
 * 4. Popularity prior (from `TOOL_POPULARITY_PRIORS` config file)
 * 5. Diversity (avoids suggesting two tools with the same `sourceHints` category in one row)
 */
export function rankSuggestions(
  context: EcosystemRankingContext,
  graph: WorkflowGraph,
  signals: EcosystemSessionSignals,
  options?: {
    priors?: Readonly<Record<string, number>>;
    weights?: typeof ECOSYSTEM_RANKING_WEIGHTS;
  }
): RankedEcosystemSuggestion[] {
  if (!context.currentOutputType || context.currentOutputType === 'none') {
    return [];
  }

  const weights = options?.weights ?? ECOSYSTEM_RANKING_WEIGHTS;
  const priors = options?.priors ?? TOOL_POPULARITY_PRIORS;
  const maxResults = Math.max(1, Math.min(weights.maxSuggestionsPerRow, context.maxResults ?? 2));

  const allTools = Object.values(graph.nodes).map((n) => n.tool);
  const currentSlug = resolveToolSlug(context.currentToolId, allTools);
  const operation = (context.currentOperation ?? '*').trim().toLowerCase();

  const dismissedSet = new Set<string>();
  if (context.dismissedToolIds) {
    for (const raw of context.dismissedToolIds) {
      const resolved = resolveToolSlug(raw, allTools);
      if (resolved) dismissedSet.add(resolved);
    }
  }

  const workflowSteps = getNextWorkflowSteps(currentSlug, context.currentOutputType, graph, {
    maxDepth: 2,
  });
  const stepMap = new Map(workflowSteps.map((s) => [s.tool.slug.toLowerCase(), s]));

  const scoredPool: RankedEcosystemSuggestion[] = [];

  for (const node of Object.values(graph.nodes)) {
    const candidate = node.tool;
    const candidateSlug = candidate.slug.toLowerCase();

    // Never suggest the active tool or dismissed tools
    if (candidateSlug === currentSlug || dismissedSet.has(candidateSlug)) {
      continue;
    }

    // Rule 1: Type fit (required)
    const spec = getArtifactMatchSpecificity(context.currentOutputType, node.accepts);
    if (spec === 0) {
      continue;
    }
    const typeFitScore =
      spec === 3
        ? weights.typeFitExact
        : spec === 2
          ? weights.typeFitSubtype
          : weights.typeFitGeneric;

    // Rule 2: Workflow fit from graph
    const graphStep = stepMap.get(candidateSlug);
    const depth = graphStep?.depth ?? 2;
    const chain = graphStep?.chain ?? [currentSlug, candidateSlug];
    let workflowFitScore = 0;
    if (graphStep) {
      workflowFitScore =
        graphStep.depth === 1 ? weights.workflowDirectEdge : weights.workflowChainDepth2;
      if (
        graph.nodes[currentSlug]?.roles.includes('source') &&
        node.roles.includes('transform')
      ) {
        workflowFitScore += weights.workflowRoleProgressionBonus;
      } else if (node.roles.includes('transform') && graphStep.depth === 1) {
        workflowFitScore += Math.max(4, Math.floor(weights.workflowRoleProgressionBonus * 0.75));
      } else if (node.roles.includes('sink') && graphStep.depth === 1) {
        workflowFitScore += 2;
      }
    }

    // Rule 3: Session frequency from in-memory session signals
    const hits = getTransitionCount(signals, currentSlug, operation, candidateSlug);
    const sessionFrequencyScore = Math.min(
      weights.sessionFrequencyCap,
      hits * weights.sessionFrequencyPerHit
    );

    // Rule 4: Static product popularity prior
    const prior = getPopularityPrior(candidateSlug, priors);
    const popularityPriorScore = Number((prior * weights.popularityPriorMultiplier).toFixed(2));

    const hintCategory = getSourceHintCategory(candidate);
    const totalScore = Number(
      (
        typeFitScore +
        workflowFitScore +
        sessionFrequencyScore +
        popularityPriorScore
      ).toFixed(2)
    );

    const reason =
      candidate.capabilities?.sourceHints?.[0] ??
      candidate.shortDescription ??
      `Continue in ${candidate.name}`;

    scoredPool.push({
      tool: candidate,
      reason,
      hintCategory,
      matchedType: context.currentOutputType,
      chain,
      depth,
      breakdown: {
        typeFitScore,
        workflowFitScore,
        sessionFrequencyScore,
        popularityPriorScore,
        hintCategory,
        totalScore,
      },
    });
  }

  scoredPool.sort((a, b) => {
    if (b.breakdown.totalScore !== a.breakdown.totalScore) {
      return b.breakdown.totalScore - a.breakdown.totalScore;
    }
    return (a.tool.order ?? 99) - (b.tool.order ?? 99);
  });

  // Rule 5: Diversity — avoid placing two tools with the same sourceHints category in one row
  const selected: RankedEcosystemSuggestion[] = [];
  const usedHintCategories = new Set<string>();

  for (const candidate of scoredPool) {
    if (selected.length >= maxResults) break;
    if (usedHintCategories.has(candidate.hintCategory)) continue;
    usedHintCategories.add(candidate.hintCategory);
    selected.push(candidate);
  }

  return selected;
}
