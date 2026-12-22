// packages/tool-shell/src/config/suggestions.config.ts
import type { ToolArtifactType, ToolIntent } from '@acklet/tool-registry';

export type OutputSizeBucket = 'tiny' | 'small' | 'medium' | 'large' | 'huge';

export type SuggestionDeviceType = 'mobile' | 'tablet' | 'desktop';

export interface SuggestionWeightsConfig {
  w1CapabilityMatch: number;
  w2AcceptanceRate: number;
  w3RecentUsage: number;
  w4ContextFit: number;
  w5InterestMatch: number;
  dismissPenalty: number;
  recentShownPenalty: number;
  notUsefulPenalty: number;
  minDisplayScore: number;
  coldStartMaxSuggestions: number;
  warmStartMaxSuggestions: number;
  usageWindowDays: number;
  halfLifeDays: number;
  maxUsageTimestampsPerTool: number;
  maxCompletionEvents: number;
  maxPairRecords: number;
  maxSessionChainEntries: number;
  largePdfBytesThreshold: number;
  manyPdfPagesThreshold: number;
  largeImageBytesThreshold: number;
  recentShownCooldownMs: number;
  popularityTieBreakerMax: number;
}

/**
 * Single tunable config object for Smart Next-Step Suggestions scoring,
 * decay windows, thresholds, and caps.
 */
export const SUGGESTION_WEIGHTS: SuggestionWeightsConfig = {
  w1CapabilityMatch: 1.0,
  w2AcceptanceRate: 0.45,
  w3RecentUsage: 0.25,
  w4ContextFit: 0.65,
  w5InterestMatch: 0.20,
  dismissPenalty: 0.65,
  recentShownPenalty: 0.35,
  notUsefulPenalty: 0.45,
  minDisplayScore: 0.85,
  coldStartMaxSuggestions: 1,
  warmStartMaxSuggestions: 2,
  usageWindowDays: 30,
  halfLifeDays: 14,
  maxUsageTimestampsPerTool: 50,
  maxCompletionEvents: 100,
  maxPairRecords: 120,
  maxSessionChainEntries: 30,
  largePdfBytesThreshold: 10 * 1024 * 1024, // 10 MB
  manyPdfPagesThreshold: 10,
  largeImageBytesThreshold: 1 * 1024 * 1024, // 1 MB
  recentShownCooldownMs: 30 * 60 * 1000, // 30 minutes
  popularityTieBreakerMax: 0.05,
};

export const SUGGESTION_STORAGE_KEYS = {
  enabled: 'suggestions:enabled',
  completions: 'suggestions:completions',
  transitions: 'suggestions:transitions',
  usage: 'suggestions:usage',
  blockedPairs: 'suggestions:blocked_pairs',
  interests: 'suggestions:interests',
  metrics: 'suggestions:metrics',
  sessionDismissed: 'acklet.suggestions.session_dismissed.v1',
  sessionChain: 'acklet.suggestions.session_chain.v1',
} as const;

export interface SuggestionResultContext {
  sourceToolId: string;
  producedType: ToolArtifactType;
  outputSizeBytes?: number | null;
  outputSizeBucket?: OutputSizeBucket;
  pageCount?: number | null;
  outputFormat?: string | null;
  requestedFormat?: string | null;
  completedIntent?: ToolIntent | null;
  deviceType?: SuggestionDeviceType;
  nowMs?: number;
}

export interface ToolCompletionSignal {
  toolId: string;
  outputType: ToolArtifactType;
  sizeBucket: OutputSizeBucket;
  timestamp: number;
}

export interface PairTransitionSignal {
  fromToolId: string;
  toToolId: string;
  acceptedCount: number;
  ignoredCount: number;
  dismissedCount: number;
  notUsefulCount: number;
  lastUpdatedAt: number;
  lastShownAt?: number;
}

export interface ToolUsageSignal {
  toolId: string;
  count: number;
  lastUsedAt: number;
  timestamps: number[];
}

export interface SuggestionMetricsSummary {
  totalShown: number;
  totalAccepted: number;
  totalDismissed: number;
  totalIgnored: number;
  totalNotUseful: number;
  totalBlocked: number;
}

export interface SuggestionStoreState {
  enabled: boolean;
  completions: ToolCompletionSignal[];
  transitions: Record<string, PairTransitionSignal>;
  usage: Record<string, ToolUsageSignal>;
  blockedPairs: Record<string, number>;
  interests: string[];
  metrics: SuggestionMetricsSummary;
}

export interface SuggestionScoreBreakdown {
  capabilityMatch: number;
  acceptanceRate: number;
  recentUsage: number;
  contextFit: number;
  interestMatch: number;
  penalty: number;
  popularityTieBreaker: number;
  weightedCapability: number;
  weightedAcceptance: number;
  weightedUsage: number;
  weightedContext: number;
  weightedInterest: number;
  totalScore: number;
  isColdStart: boolean;
}

export interface ScoredSuggestion {
  toolId: string;
  slug: string;
  name: string;
  icon: string;
  category: string;
  score: number;
  breakdown: SuggestionScoreBreakdown;
  reasonKey: string;
  reasonParams?: Record<string, string | number>;
  whyKey: string;
  whyParams?: Record<string, string | number>;
}

export function classifyOutputSizeBucket(bytes?: number | null): OutputSizeBucket {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return 'small';
  }
  if (bytes < 100 * 1024) return 'tiny';
  if (bytes < 1024 * 1024) return 'small';
  if (bytes <= 10 * 1024 * 1024) return 'medium';
  if (bytes <= 50 * 1024 * 1024) return 'large';
  return 'huge';
}

export function buildPairKey(fromToolId: string, toToolId: string): string {
  return `${fromToolId.trim().toLowerCase()}->${toToolId.trim().toLowerCase()}`;
}

export function createEmptyMetrics(): SuggestionMetricsSummary {
  return {
    totalShown: 0,
    totalAccepted: 0,
    totalDismissed: 0,
    totalIgnored: 0,
    totalNotUseful: 0,
    totalBlocked: 0,
  };
}

export function createEmptySuggestionState(): SuggestionStoreState {
  return {
    enabled: true,
    completions: [],
    transitions: {},
    usage: {},
    blockedPairs: {},
    interests: [],
    metrics: createEmptyMetrics(),
  };
}
