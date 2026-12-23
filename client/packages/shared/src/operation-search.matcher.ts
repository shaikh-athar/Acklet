// packages/shared/src/operation-search.matcher.ts
import {
  getReadyOperations,
  getOperationUrl,
  OperationConfig,
} from './operations.config';
import {
  getActiveToolsConfig,
  ToolRouteConfig,
} from './tools.config';
import { getToolUrl, SubdomainConfig } from './subdomain.util';
import { lookupI18nPath, tKey } from './i18n/translate.util';
import { EN_TRANSLATIONS } from './i18n/en';

export interface OperationMatchCandidate {
  operation: OperationConfig;
  url: string;
  score: number;
  matchedBy: 'exact' | 'phrase' | 'tokens';
}

export type OperationSearchDecision =
  | {
      outcome: 'operation';
      operation: OperationConfig;
      url: string;
      score: number;
      matches: OperationMatchCandidate[];
      query: string;
    }
  | {
      outcome: 'tool';
      tool: ToolRouteConfig;
      url: string;
      matches: OperationMatchCandidate[];
      query: string;
    }
  | {
      outcome: 'disambiguate';
      matches: OperationMatchCandidate[];
      query: string;
    }
  | {
      outcome: 'none';
      matches: OperationMatchCandidate[];
      query: string;
    };

export interface MatchOperationOptions {
  operations?: readonly OperationConfig[];
  tools?: readonly ToolRouteConfig[];
  urlConfig?: SubdomainConfig;
  maxDisambiguate?: number;
}

/**
 * Normalizes a user search query for deterministic keyword matching:
 * lowercase, trim, unify arrows (`->`/`→` -> `to`), normalize size units (`10kb` -> `10 kb`),
 * strip punctuation, and collapse whitespace.
 */
export function normalizeSearchQuery(raw: string): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/→|->/g, ' to ')
    .replace(/(\d+)\s*(kb|mb|gb)\b/gi, '$1 $2')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeNormalized(normalized: string): string[] {
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

const STOP_WORDS = new Set(['to', 'for', 'a', 'an', 'the', 'and', 'or', 'of', 'in', 'from', 'with', 'into', 'by', 'on']);

function getMeaningfulTokens(tokens: string[]): string[] {
  const meaningful = tokens.filter(t => !STOP_WORDS.has(t));
  return meaningful.length > 0 ? meaningful : tokens;
}

function scoreOperation(
  op: OperationConfig,
  normQuery: string,
  queryTokens: string[],
  meaningfulQueryTokens: string[],
  urlConfig?: SubdomainConfig
): OperationMatchCandidate | null {
  const candidates = new Set<string>();
  candidates.add(normalizeSearchQuery(op.operationSlug.replace(/-/g, ' ')));
  const resolvedH1 = tKey(op.h1);
  if (resolvedH1) candidates.add(normalizeSearchQuery(resolvedH1));
  const enH1 = lookupI18nPath(EN_TRANSLATIONS as unknown as Record<string, unknown>, op.h1);
  if (typeof enH1 === 'string' && enH1 !== resolvedH1) candidates.add(normalizeSearchQuery(enH1));
  for (const kw of op.keywords) {
    const n = normalizeSearchQuery(kw);
    if (n) candidates.add(n);
  }

  // 1. Exact normalized match
  for (const phrase of candidates) {
    if (phrase === normQuery) {
      return {
        operation: op,
        url: getOperationUrl(op, urlConfig),
        score: 100,
        matchedBy: 'exact',
      };
    }
  }

  // 2. Phrase containment match
  let bestPhraseScore = 0;
  for (const phrase of candidates) {
    if (phrase.length < 3) continue;
    const boundedPhrase = ` ${phrase} `;
    const boundedQuery = ` ${normQuery} `;
    if (boundedQuery.includes(boundedPhrase)) {
      const ratio = phrase.length / Math.max(normQuery.length, 1);
      bestPhraseScore = Math.max(bestPhraseScore, Math.round(80 + ratio * 15));
    } else if (normQuery.length >= 4 && boundedPhrase.includes(boundedQuery)) {
      const ratio = normQuery.length / Math.max(phrase.length, 1);
      bestPhraseScore = Math.max(bestPhraseScore, Math.round(62 + ratio * 25));
    }
  }

  if (bestPhraseScore > 0) {
    return {
      operation: op,
      url: getOperationUrl(op, urlConfig),
      score: Math.min(bestPhraseScore, 96),
      matchedBy: 'phrase',
    };
  }

  // 3. Token overlap scoring
  const opTokenPool = new Set<string>();
  for (const phrase of candidates) {
    for (const tok of tokenizeNormalized(phrase)) {
      opTokenPool.add(tok);
    }
  }
  for (const tok of tokenizeNormalized(normalizeSearchQuery(op.toolSlug.replace(/-/g, ' ')))) {
    opTokenPool.add(tok);
  }

  let matchedCount = 0;
  let exactNumericMismatch = false;
  const queryNums = queryTokens.filter(t => /^\d+$/.test(t));
  const opNums = [...opTokenPool].filter(t => /^\d+$/.test(t));

  for (const num of queryNums) {
    if (!opNums.includes(num)) {
      exactNumericMismatch = true;
      break;
    }
  }
  if (exactNumericMismatch) {
    return null;
  }

  for (const qt of meaningfulQueryTokens) {
    if (opTokenPool.has(qt)) {
      matchedCount += 1;
    } else if (qt.length >= 3 && [...opTokenPool].some(ot => ot.startsWith(qt) || qt.startsWith(ot))) {
      matchedCount += 0.65;
    }
  }

  const coverage = matchedCount / Math.max(meaningfulQueryTokens.length, 1);
  if (coverage < 0.65) {
    return null;
  }

  // Penalize overly generic partial hits relative to total operation tokens
  const opSpecificity = matchedCount / Math.max([...opTokenPool].filter(t => !STOP_WORDS.has(t)).length, 1);
  const rawScore = Math.round(45 + coverage * 26 + opSpecificity * 12);

  return {
    operation: op,
    url: getOperationUrl(op, urlConfig),
    score: Math.min(rawScore, 79),
    matchedBy: 'tokens',
  };
}

function findMatchingTool(normQuery: string, tools: readonly ToolRouteConfig[]): { tool: ToolRouteConfig; exact: boolean } | null {
  let exactMatch: ToolRouteConfig | null = null;
  let prefixMatch: ToolRouteConfig | null = null;

  for (const tool of tools) {
    if (tool.status === 'hidden') continue;
    const enTitle = lookupI18nPath(EN_TRANSLATIONS as unknown as Record<string, unknown>, tool.title);
    const terms = [
      normalizeSearchQuery(tKey(tool.title)),
      ...(typeof enTitle === 'string' ? [normalizeSearchQuery(enTitle)] : []),
      normalizeSearchQuery(tool.slug.replace(/-/g, ' ')),
      normalizeSearchQuery(tool.id.replace(/-/g, ' ')),
      ...tool.aliases.map(a => normalizeSearchQuery(a.replace(/-/g, ' '))),
    ].filter(Boolean);

    if (terms.includes(normQuery)) {
      exactMatch = tool;
      break;
    }

    if (!prefixMatch && normQuery.length >= 3) {
      const qTokens = getMeaningfulTokens(tokenizeNormalized(normQuery));
      const tTokens = getMeaningfulTokens(tokenizeNormalized(terms[0] || ''));
      if (
        qTokens.length > 0 &&
        qTokens.every(qt => tTokens.some(tt => tt === qt || tt.startsWith(qt)))
      ) {
        prefixMatch = tool;
      }
    }
  }

  if (exactMatch) return { tool: exactMatch, exact: true };
  if (prefixMatch) return { tool: prefixMatch, exact: false };
  return null;
}

/**
 * Pure, framework-agnostic keyword search matcher mapping queries to ready operations,
 * tool base pages, ambiguity disambiguation lists (max 5), or standard search fallback.
 */
export function matchOperationSearch(
  rawQuery: string,
  options: MatchOperationOptions = {}
): OperationSearchDecision {
  const normQuery = normalizeSearchQuery(rawQuery);
  if (!normQuery) {
    return { outcome: 'none', matches: [], query: rawQuery };
  }

  const operations = options.operations
    ? [...options.operations]
    : getReadyOperations();
  const tools = options.tools ?? getActiveToolsConfig();
  const maxDisambiguate = Math.min(Math.max(options.maxDisambiguate ?? 5, 1), 5);

  const queryTokens = tokenizeNormalized(normQuery);
  const meaningfulQueryTokens = getMeaningfulTokens(queryTokens);

  const scored: OperationMatchCandidate[] = [];
  for (const op of operations) {
    if (op.status !== 'ready') continue;
    const hit = scoreOperation(op, normQuery, queryTokens, meaningfulQueryTokens, options.urlConfig);
    if (hit) {
      scored.push(hit);
    }
  }

  scored.sort((a, b) => b.score - a.score || a.operation.h1.localeCompare(b.operation.h1));

  const toolMatch = findMatchingTool(normQuery, tools);
  const top = scored[0];
  const second = scored[1];

  // Tool-level exact match beats generic partial matches (e.g., "image compressor", "file converter")
  if (toolMatch?.exact && (!top || top.score < 95)) {
    return {
      outcome: 'tool',
      tool: toolMatch.tool,
      url: getToolUrl(toolMatch.tool.slug, options.urlConfig),
      matches: scored.slice(0, maxDisambiguate),
      query: rawQuery,
    };
  }

  // Strong single operation match -> redirect directly
  if (
    top &&
    (top.score === 100 ||
      (top.score >= 80 && (!second || top.score - second.score >= 10 || second.score < 70)))
  ) {
    return {
      outcome: 'operation',
      operation: top.operation,
      url: top.url,
      score: top.score,
      matches: scored.slice(0, maxDisambiguate),
      query: rawQuery,
    };
  }

  // Ambiguous or multiple close operation candidates -> show max 5 list (do not guess)
  if (scored.length >= 2) {
    const closeCandidates = scored.filter(c => c.score >= 45).slice(0, maxDisambiguate);
    if (closeCandidates.length >= 2) {
      return {
        outcome: 'disambiguate',
        matches: closeCandidates,
        query: rawQuery,
      };
    }
  }

  // Single moderately strong match without competing candidates
  if (top && top.score >= 70 && !toolMatch) {
    return {
      outcome: 'operation',
      operation: top.operation,
      url: top.url,
      score: top.score,
      matches: [top],
      query: rawQuery,
    };
  }

  // Non-exact tool match (e.g. "compressor", "passport")
  if (toolMatch) {
    return {
      outcome: 'tool',
      tool: toolMatch.tool,
      url: getToolUrl(toolMatch.tool.slug, options.urlConfig),
      matches: scored.slice(0, maxDisambiguate),
      query: rawQuery,
    };
  }

  // Single weak partial candidate -> treat as non-redirect search if score < 70
  return {
    outcome: 'none',
    matches: scored.slice(0, maxDisambiguate),
    query: rawQuery,
  };
}
