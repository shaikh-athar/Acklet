// packages/tool-shell/src/services/suggestion-scoring.ts
import {
  getCandidateTools,
  TOOL_REGISTRY,
  type ToolIntent,
  type ToolRegistryItem,
} from '@acklet/tool-registry';
import {
  buildPairKey,
  classifyOutputSizeBucket,
  SUGGESTION_WEIGHTS,
  type OutputSizeBucket,
  type PairTransitionSignal,
  type ScoredSuggestion,
  type SuggestionResultContext,
  type SuggestionScoreBreakdown,
  type SuggestionStoreState,
  type SuggestionWeightsConfig,
  type ToolUsageSignal,
} from '../config/suggestions.config';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ScoringOptions {
  state: SuggestionStoreState;
  sessionDismissedPairs?: ReadonlySet<string> | readonly string[];
  tools?: readonly ToolRegistryItem[];
  weights?: SuggestionWeightsConfig;
}

export function computeDecayFactor(
  timestampMs: number,
  nowMs: number,
  halfLifeDays: number
): number {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return 0;
  const ageDays = Math.max(0, (nowMs - timestampMs) / MS_PER_DAY);
  if (halfLifeDays <= 0) return 1;
  return Math.pow(0.5, ageDays / halfLifeDays);
}

export function resolveCanonicalToolId(
  rawIdOrSlug: string | null | undefined,
  tools?: readonly ToolRegistryItem[]
): string {
  const clean = (rawIdOrSlug ?? '').trim().toLowerCase();
  if (!clean) return '';

  const reg = TOOL_REGISTRY[clean];
  if (reg) return reg.slug.toLowerCase();

  if (tools) {
    const match = tools.find(
      (t) => t.id.toLowerCase() === clean || t.slug.toLowerCase() === clean
    );
    if (match) return match.slug.toLowerCase();
  }
  return clean;
}

export function isColdStartState(
  state: SuggestionStoreState,
  sourceToolId: string,
  nowMs: number,
  weights = SUGGESTION_WEIGHTS
): boolean {
  if (state.interests.length > 0) return false;
  if (Object.keys(state.transitions).length > 0) return false;

  const cutoffMs = nowMs - weights.usageWindowDays * MS_PER_DAY;
  const activeCompletions = state.completions.filter((c) => c.timestamp >= cutoffMs);

  // Exclude at most the single just-recorded completion of the current tool
  let skippedCurrent = false;
  let priorCount = 0;
  for (let i = activeCompletions.length - 1; i >= 0; i--) {
    const c = activeCompletions[i];
    if (!skippedCurrent && c.toolId === sourceToolId) {
      skippedCurrent = true;
      continue;
    }
    priorCount++;
  }
  if (priorCount > 0) return false;

  for (const usage of Object.values(state.usage)) {
    const recentTimestamps = usage.timestamps.filter((ts) => ts >= cutoffMs);
    if (usage.toolId === sourceToolId) {
      if (recentTimestamps.length > 1) return false;
    } else if (recentTimestamps.length > 0) {
      return false;
    }
  }

  return true;
}

function computeAcceptanceRate(
  pair: PairTransitionSignal | undefined,
  nowMs: number,
  halfLifeDays: number
): number {
  if (!pair) return 0;
  const decay = computeDecayFactor(pair.lastUpdatedAt, nowMs, halfLifeDays);
  const pos = pair.acceptedCount;
  const neg = pair.dismissedCount + pair.notUsefulCount + pair.ignoredCount * 0.35;
  const denom = pos + neg;
  if (denom <= 0) return 0;
  return Math.min(1, Math.max(0, (pos / denom) * decay));
}

function computeRecentUsageScore(
  usage: ToolUsageSignal | undefined,
  nowMs: number,
  windowDays: number,
  halfLifeDays: number
): number {
  if (!usage || usage.timestamps.length === 0) return 0;
  const cutoffMs = nowMs - windowDays * MS_PER_DAY;
  let decayedSum = 0;
  for (const ts of usage.timestamps) {
    if (ts >= cutoffMs) {
      decayedSum += computeDecayFactor(ts, nowMs, halfLifeDays);
    }
  }
  return Math.min(1, decayedSum / 5);
}

function computeInterestMatch(
  candidate: ToolRegistryItem,
  interests: readonly string[]
): number {
  if (!interests || interests.length === 0) return 0;
  const normalizedInterests = new Set(interests.map((i) => i.trim().toLowerCase()).filter(Boolean));
  if (normalizedInterests.size === 0) return 0;

  const tokens = [
    candidate.category.toLowerCase(),
    candidate.categorySlug?.toLowerCase() ?? '',
    candidate.capabilities?.intent?.toLowerCase() ?? '',
    ...(candidate.capabilities?.tags.map((t) => t.toLowerCase()) ?? []),
  ].filter(Boolean);

  return tokens.some((token) => normalizedInterests.has(token)) ? 1 : 0;
}

function computePenalty(
  pair: PairTransitionSignal | undefined,
  nowMs: number,
  weights: typeof SUGGESTION_WEIGHTS
): number {
  if (!pair) return 0;
  const decay = computeDecayFactor(pair.lastUpdatedAt, nowMs, weights.halfLifeDays);
  const totalDecisions = pair.acceptedCount + pair.dismissedCount + pair.notUsefulCount;
  const dismissRatio = totalDecisions > 0
    ? (pair.dismissedCount + pair.notUsefulCount) / totalDecisions
    : 0;

  let penalty = dismissRatio * decay * weights.dismissPenalty;
  if (pair.notUsefulCount > 0) {
    penalty += Math.min(1, pair.notUsefulCount / 2) * decay * weights.notUsefulPenalty;
  }

  if (pair.lastShownAt && nowMs - pair.lastShownAt < weights.recentShownCooldownMs) {
    const remainingRatio =
      1 - (nowMs - pair.lastShownAt) / weights.recentShownCooldownMs;
    penalty += remainingRatio * weights.recentShownPenalty;
  }

  return penalty;
}

function resolveSizeBucket(context: SuggestionResultContext): OutputSizeBucket {
  if (context.outputSizeBucket) return context.outputSizeBucket;
  return classifyOutputSizeBucket(context.outputSizeBytes);
}

function isRepeatingSameAction(
  candidate: ToolRegistryItem,
  sourceTool: ToolRegistryItem | undefined,
  completedIntent: ToolIntent | null | undefined
): boolean {
  const effectiveIntent = completedIntent ?? sourceTool?.capabilities?.intent;
  const candidateIntent = candidate.capabilities?.intent;
  if (!effectiveIntent || !candidateIntent) return false;

  if (effectiveIntent === 'compress' && candidateIntent === 'compress') return true;
  if (effectiveIntent === 'convert' && candidateIntent === 'convert') return true;
  if (effectiveIntent === 'extract' && candidateIntent === 'extract') return true;

  // For 'edit' or 'share' or 'generate', only block if they share the exact primary action tag
  if (effectiveIntent === candidateIntent) {
    const sourceTags = new Set(sourceTool?.capabilities?.tags ?? []);
    const candidateTags = candidate.capabilities?.tags ?? [];
    const actionTags = ['merge', 'split', 'trim', 'crop', 'watermark', 'shorten', 'clipboard', 'qr', 'barcode'];
    for (const tag of actionTags) {
      if (sourceTags.has(tag) && candidateTags.includes(tag)) {
        return true;
      }
    }
  }
  return false;
}

function evaluateContextRule(
  candidate: ToolRegistryItem,
  context: SuggestionResultContext,
  weights: typeof SUGGESTION_WEIGHTS
): {
  eligible: boolean;
  contextFit: number;
  reasonKey: string;
  reasonParams?: Record<string, string | number>;
} {
  const slug = candidate.slug.toLowerCase();
  const intent = candidate.capabilities?.intent;
  const tags = candidate.capabilities?.tags ?? [];
  const sizeBucket = resolveSizeBucket(context);
  const sizeBytes = context.outputSizeBytes ?? null;
  const sizeMb = sizeBytes ? Math.max(1, Math.round(sizeBytes / (1024 * 1024))) : 0;

  // Audio format rule: suggest Trimmer or Converter only if format differs from requested
  if (context.producedType === 'audio') {
    const outFmt = context.outputFormat?.trim().toLowerCase();
    const reqFmt = context.requestedFormat?.trim().toLowerCase();
    if (outFmt && reqFmt && outFmt === reqFmt && intent === 'convert') {
      return { eligible: false, contextFit: 0, reasonKey: '' };
    }
    if (slug === 'audio-trimmer') {
      return {
        eligible: true,
        contextFit: 0.65,
        reasonKey: 'suggestions.reasons.audioTrim',
      };
    }
    if (slug === 'audio-converter') {
      return {
        eligible: true,
        contextFit: 0.65,
        reasonKey: 'suggestions.reasons.audioConvert',
      };
    }
  }

  // PDF context rules: large PDF -> Compress before Share; many pages -> Split
  if (context.producedType === 'pdf') {
    const isLargePdf =
      (sizeBytes !== null && sizeBytes > weights.largePdfBytesThreshold) ||
      sizeBucket === 'large' ||
      sizeBucket === 'huge';
    const hasManyPages =
      typeof context.pageCount === 'number' &&
      context.pageCount >= weights.manyPdfPagesThreshold;

    if (isLargePdf) {
      if (intent === 'compress') {
        return {
          eligible: true,
          contextFit: 0.95,
          reasonKey: sizeMb > 0 ? 'suggestions.reasons.largePdfCompressWithSize' : 'suggestions.reasons.largePdfCompress',
          reasonParams: sizeMb > 0 ? { sizeMb } : undefined,
        };
      }
      if (intent === 'share') {
        return {
          eligible: true,
          contextFit: 0.25,
          reasonKey: 'suggestions.reasons.shareOutput',
        };
      }
    }

    if (hasManyPages && (intent === 'extract' || tags.includes('split'))) {
      return {
        eligible: true,
        contextFit: 0.85,
        reasonKey: 'suggestions.reasons.manyPagesSplit',
        reasonParams: { pages: context.pageCount! },
      };
    }

    if (intent === 'compress') {
      return {
        eligible: true,
        contextFit: 0.45,
        reasonKey: 'suggestions.reasons.compressPdf',
      };
    }
    if (intent === 'extract') {
      return {
        eligible: true,
        contextFit: 0.40,
        reasonKey: 'suggestions.reasons.splitPdf',
      };
    }
  }

  // Image context rules: still large (especially after conversion/edit) -> Image Compressor
  if (context.producedType === 'image') {
    const isLargeImage =
      (sizeBytes !== null && sizeBytes >= weights.largeImageBytesThreshold) ||
      sizeBucket === 'large' ||
      sizeBucket === 'huge';
    if (isLargeImage && intent === 'compress') {
      return {
        eligible: true,
        contextFit: 0.95,
        reasonKey: sizeMb >= 1 ? 'suggestions.reasons.largeImageCompressWithSize' : 'suggestions.reasons.largeImageCompress',
        reasonParams: sizeMb >= 1 ? { sizeMb } : undefined,
      };
    }
    if (intent === 'compress') {
      return {
        eligible: true,
        contextFit: 0.50,
        reasonKey: 'suggestions.reasons.compressImage',
      };
    }
    if (tags.includes('exif')) {
      return {
        eligible: true,
        contextFit: 0.40,
        reasonKey: 'suggestions.reasons.stripMetadata',
      };
    }
  }

  // Text or URL output: Clipboard, QR Code, or URL Shortener
  if (context.producedType === 'url' || context.producedType === 'text') {
    const mobileBoost = context.deviceType === 'mobile' || context.deviceType === 'tablet' ? 0.1 : 0;
    if (slug === 'clipboard') {
      return {
        eligible: true,
        contextFit: 0.60 + mobileBoost,
        reasonKey: 'suggestions.reasons.sendToClipboard',
      };
    }
    if (slug === 'qr-generator') {
      return {
        eligible: true,
        contextFit: (context.producedType === 'url' ? 0.62 : 0.45) + mobileBoost,
        reasonKey: 'suggestions.reasons.makeQr',
      };
    }
    if (slug === 'url-shortener') {
      return {
        eligible: true,
        contextFit: 0.58,
        reasonKey: 'suggestions.reasons.shortenLink',
      };
    }
  }

  if (intent === 'share') {
    return {
      eligible: true,
      contextFit: 0.35,
      reasonKey: 'suggestions.reasons.shareOutput',
    };
  }

  return {
    eligible: true,
    contextFit: 0.15,
    reasonKey: 'suggestions.reasons.compatibleNextStep',
  };
}

function selectWhyReason(
  breakdown: SuggestionScoreBreakdown,
  reasonKey: string
): { whyKey: string; whyParams?: Record<string, string | number> } {
  if (breakdown.isColdStart) {
    if (breakdown.contextFit >= 0.7) {
      return { whyKey: 'suggestions.why.contextMatch', whyParams: { reasonKey } };
    }
    return { whyKey: 'suggestions.why.coldStartCapability' };
  }
  if (breakdown.contextFit >= 0.7) {
    return { whyKey: 'suggestions.why.contextSignal' };
  }
  if (breakdown.acceptanceRate >= 0.5) {
    return { whyKey: 'suggestions.why.frequentPair' };
  }
  if (breakdown.interestMatch > 0) {
    return { whyKey: 'suggestions.why.matchesInterests' };
  }
  if (breakdown.recentUsage >= 0.3) {
    return { whyKey: 'suggestions.why.recentUsage' };
  }
  return { whyKey: 'suggestions.why.capabilityMatch' };
}

/**
 * Pure scoring & ranking engine for Smart Next-Step Suggestions.
 * Computes all candidates from typed capabilities and scores them transparently.
 */
export function scoreSuggestionCandidates(
  context: SuggestionResultContext,
  options: ScoringOptions
): ScoredSuggestion[] {
  const { state } = options;
  if (!state.enabled) return [];
  if (!context.producedType || context.producedType === 'none') return [];

  const weights = options.weights ?? SUGGESTION_WEIGHTS;
  const nowMs = context.nowMs ?? Date.now();
  const sourceSlug = resolveCanonicalToolId(context.sourceToolId, options.tools);
  const sourceTool = options.tools
    ? options.tools.find(
        (t) => t.slug.toLowerCase() === sourceSlug || t.id.toLowerCase() === sourceSlug
      )
    : TOOL_REGISTRY[sourceSlug];

  // Gather session + persistent pair exclusions
  const excludedToolIds = new Set<string>();
  if (options.sessionDismissedPairs) {
    for (const pairKey of options.sessionDismissedPairs) {
      const [from, to] = pairKey.toLowerCase().split('->');
      if (from === sourceSlug && to) {
        excludedToolIds.add(to);
      }
    }
  }
  for (const pairKey of Object.keys(state.blockedPairs)) {
    const [from, to] = pairKey.toLowerCase().split('->');
    if (from === sourceSlug && to) {
      excludedToolIds.add(to);
    }
  }

  const candidates = getCandidateTools(context.producedType, {
    currentToolId: sourceSlug,
    dismissedToolIds: excludedToolIds,
    tools: options.tools,
  });

  if (candidates.length === 0) return [];

  const coldStart = isColdStartState(state, sourceSlug, nowMs, weights);
  const scored: ScoredSuggestion[] = [];

  for (const candidate of candidates) {
    if (isRepeatingSameAction(candidate, sourceTool, context.completedIntent)) {
      continue;
    }

    const ctxEval = evaluateContextRule(candidate, context, weights);
    if (!ctxEval.eligible) continue;

    const candidateSlug = candidate.slug.toLowerCase();
    const pairKey = buildPairKey(sourceSlug, candidateSlug);
    const pairSignal = state.transitions[pairKey];
    const usageSignal = state.usage[candidateSlug];

    const capabilityMatch = candidate.capabilities?.accepts.includes(context.producedType) ? 1 : 0;
    if (capabilityMatch === 0) continue;

    const acceptanceRate = coldStart
      ? 0
      : computeAcceptanceRate(pairSignal, nowMs, weights.halfLifeDays);
    const recentUsage = coldStart
      ? 0
      : computeRecentUsageScore(usageSignal, nowMs, weights.usageWindowDays, weights.halfLifeDays);
    const contextFit = ctxEval.contextFit;
    const interestMatch = coldStart ? 0 : computeInterestMatch(candidate, state.interests);
    const penalty = coldStart ? 0 : computePenalty(pairSignal, nowMs, weights);

    // Neutral popularity order derived from manifest order (and featured status)
    const orderRank = candidate.order ?? 99;
    const popularityTieBreaker =
      (1 / (1 + Math.max(0, orderRank))) * weights.popularityTieBreakerMax +
      (candidate.featured ? 0.005 : 0);

    const weightedCapability = weights.w1CapabilityMatch * capabilityMatch;
    const weightedAcceptance = weights.w2AcceptanceRate * acceptanceRate;
    const weightedUsage = weights.w3RecentUsage * recentUsage;
    const weightedContext = weights.w4ContextFit * contextFit;
    const weightedInterest = weights.w5InterestMatch * interestMatch;

    const totalScore =
      weightedCapability +
      weightedAcceptance +
      weightedUsage +
      weightedContext +
      weightedInterest +
      popularityTieBreaker -
      penalty;

    if (totalScore < weights.minDisplayScore) {
      continue;
    }

    const breakdown: SuggestionScoreBreakdown = {
      capabilityMatch,
      acceptanceRate,
      recentUsage,
      contextFit,
      interestMatch,
      penalty,
      popularityTieBreaker,
      weightedCapability,
      weightedAcceptance,
      weightedUsage,
      weightedContext,
      weightedInterest,
      totalScore,
      isColdStart: coldStart,
    };

    const why = selectWhyReason(breakdown, ctxEval.reasonKey);

    scored.push({
      toolId: candidate.id,
      slug: candidate.slug,
      name: candidate.name,
      icon: candidate.icon,
      category: candidate.category,
      score: totalScore,
      breakdown,
      reasonKey: ctxEval.reasonKey,
      reasonParams: ctxEval.reasonParams,
      whyKey: why.whyKey,
      whyParams: why.whyParams,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));

  const limit = coldStart
    ? weights.coldStartMaxSuggestions
    : weights.warmStartMaxSuggestions;
  return scored.slice(0, limit);
}
