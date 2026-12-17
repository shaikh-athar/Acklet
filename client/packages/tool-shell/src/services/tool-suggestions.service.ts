// packages/tool-shell/src/services/tool-suggestions.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import type { ToolRegistryItem } from '@acklet/tool-registry';
import { ToolStorageService } from './tool-storage.service';
import { ResponsiveService } from './responsive.service';
import {
  SUGGESTION_STORAGE_KEYS,
  SUGGESTION_WEIGHTS,
  buildPairKey,
  classifyOutputSizeBucket,
  createEmptyMetrics,
  createEmptySuggestionState,
  type SuggestionDeviceType,
  type PairTransitionSignal,
  type ScoredSuggestion,
  type SuggestionMetricsSummary,
  type SuggestionResultContext,
  type SuggestionStoreState,
  type ToolCompletionSignal,
  type ToolUsageSignal,
} from '../config/suggestions.config';
import {
  resolveCanonicalToolId,
  scoreSuggestionCandidates,
} from './suggestion-scoring';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type SuggestionDismissMode = 'session' | 'not_useful' | 'never';

export interface StoredSignalCounts {
  completionsCount: number;
  toolsUsedCount: number;
  transitionsCount: number;
  blockedPairsCount: number;
  interestsCount: number;
  sessionChainLength: number;
  metrics: SuggestionMetricsSummary;
}

@Injectable({
  providedIn: 'root',
})
export class ToolSuggestionsService {
  private readonly storage = inject(ToolStorageService);
  private readonly responsive = inject(ResponsiveService, { optional: true });

  private readonly state = signal<SuggestionStoreState>(this.loadState());
  private readonly sessionDismissed = signal<Set<string>>(this.loadSessionDismissed());
  private readonly sessionChain = signal<string[]>(this.loadSessionChain());

  readonly isEnabled = computed<boolean>(() => this.state().enabled);
  readonly interests = computed<readonly string[]>(() => this.state().interests);
  readonly metrics = computed<SuggestionMetricsSummary>(() => this.state().metrics);
  readonly sessionChainLength = computed<number>(() => this.sessionChain().length);

  readonly storedSignalCounts = computed<StoredSignalCounts>(() => {
    const s = this.state();
    return {
      completionsCount: s.completions.length,
      toolsUsedCount: Object.keys(s.usage).length,
      transitionsCount: Object.keys(s.transitions).length,
      blockedPairsCount: Object.keys(s.blockedPairs).length,
      interestsCount: s.interests.length,
      sessionChainLength: this.sessionChain().length,
      metrics: { ...s.metrics },
    };
  });

  setEnabled(enabled: boolean): void {
    this.storage.setItem(SUGGESTION_STORAGE_KEYS.enabled, enabled);
    this.state.update((prev) => ({ ...prev, enabled }));
  }

  setInterests(interests: readonly string[]): void {
    const cleaned = Array.from(
      new Set(interests.map((x) => x.trim()).filter(Boolean))
    ).slice(0, 20);
    this.storage.setItem(SUGGESTION_STORAGE_KEYS.interests, cleaned);
    this.state.update((prev) => ({ ...prev, interests: cleaned }));
  }

  recordCompletion(context: SuggestionResultContext): void {
    if (!this.state().enabled) return;

    const nowMs = context.nowMs ?? Date.now();
    const cutoffMs = nowMs - SUGGESTION_WEIGHTS.usageWindowDays * MS_PER_DAY;
    const toolId = resolveCanonicalToolId(context.sourceToolId);
    if (!toolId) return;

    const sizeBucket =
      context.outputSizeBucket ?? classifyOutputSizeBucket(context.outputSizeBytes);

    const nextSignal: ToolCompletionSignal = {
      toolId,
      outputType: context.producedType,
      sizeBucket,
      timestamp: nowMs,
    };

    const current = this.state();

    const prunedCompletions = current.completions
      .filter((c) => c.timestamp >= cutoffMs)
      .concat(nextSignal)
      .slice(-SUGGESTION_WEIGHTS.maxCompletionEvents);

    const nextUsage: Record<string, ToolUsageSignal> = {};
    for (const [key, entry] of Object.entries(current.usage)) {
      const validTs = entry.timestamps.filter((ts) => ts >= cutoffMs);
      if (validTs.length > 0) {
        nextUsage[key] = {
          ...entry,
          count: validTs.length,
          timestamps: validTs.slice(-SUGGESTION_WEIGHTS.maxUsageTimestampsPerTool),
        };
      }
    }

    const existingToolUsage = nextUsage[toolId] ?? {
      toolId,
      count: 0,
      lastUsedAt: 0,
      timestamps: [],
    };
    const updatedTimestamps = [...existingToolUsage.timestamps, nowMs].slice(
      -SUGGESTION_WEIGHTS.maxUsageTimestampsPerTool
    );
    nextUsage[toolId] = {
      toolId,
      count: updatedTimestamps.length,
      lastUsedAt: nowMs,
      timestamps: updatedTimestamps,
    };

    this.storage.setItem(SUGGESTION_STORAGE_KEYS.completions, prunedCompletions);
    this.storage.setItem(SUGGESTION_STORAGE_KEYS.usage, nextUsage);

    this.state.update((prev) => ({
      ...prev,
      completions: prunedCompletions,
      usage: nextUsage,
    }));

    this.appendToSessionChain(toolId);
  }

  getSuggestions(
    context: SuggestionResultContext,
    tools?: readonly ToolRegistryItem[]
  ): ScoredSuggestion[] {
    const s = this.state();
    if (!s.enabled) return [];

    const enrichedContext: SuggestionResultContext = {
      ...context,
      deviceType: context.deviceType ?? this.resolveDeviceType(),
    };

    return scoreSuggestionCandidates(enrichedContext, {
      state: s,
      sessionDismissedPairs: this.sessionDismissed(),
      tools,
    });
  }

  /**
   * Returns all eligible scored candidates (not capped to 1-2) for dev diagnostics.
   */
  getAllScoredCandidates(
    context: SuggestionResultContext,
    tools?: readonly ToolRegistryItem[]
  ): ScoredSuggestion[] {
    const s = this.state();
    if (!s.enabled) return [];

    const enrichedContext: SuggestionResultContext = {
      ...context,
      deviceType: context.deviceType ?? this.resolveDeviceType(),
    };

    return scoreSuggestionCandidates(enrichedContext, {
      state: s,
      sessionDismissedPairs: this.sessionDismissed(),
      tools,
      weights: {
        ...SUGGESTION_WEIGHTS,
        coldStartMaxSuggestions: 99,
        warmStartMaxSuggestions: 99,
        minDisplayScore: 0,
      },
    });
  }

  recordShown(fromToolId: string, toToolIds: readonly string[], nowMs = Date.now()): void {
    if (!this.state().enabled || toToolIds.length === 0) return;

    const fromSlug = resolveCanonicalToolId(fromToolId);
    const nextTransitions = { ...this.state().transitions };

    for (const rawTo of toToolIds) {
      const toSlug = resolveCanonicalToolId(rawTo);
      if (!fromSlug || !toSlug) continue;
      const key = buildPairKey(fromSlug, toSlug);
      const existing = this.getOrCreatePair(nextTransitions[key], fromSlug, toSlug, nowMs);
      nextTransitions[key] = {
        ...existing,
        lastShownAt: nowMs,
      };
    }

    const nextMetrics: SuggestionMetricsSummary = {
      ...this.state().metrics,
      totalShown: this.state().metrics.totalShown + toToolIds.length,
    };

    this.persistTransitionsAndMetrics(nextTransitions, nextMetrics);
  }

  recordAccepted(fromToolId: string, toToolId: string, nowMs = Date.now()): void {
    const fromSlug = resolveCanonicalToolId(fromToolId);
    const toSlug = resolveCanonicalToolId(toToolId);
    if (!fromSlug || !toSlug) return;

    const key = buildPairKey(fromSlug, toSlug);
    const nextTransitions = { ...this.state().transitions };
    const existing = this.getOrCreatePair(nextTransitions[key], fromSlug, toSlug, nowMs);
    nextTransitions[key] = {
      ...existing,
      acceptedCount: existing.acceptedCount + 1,
      lastUpdatedAt: nowMs,
    };

    const nextMetrics: SuggestionMetricsSummary = {
      ...this.state().metrics,
      totalAccepted: this.state().metrics.totalAccepted + 1,
    };

    this.persistTransitionsAndMetrics(nextTransitions, nextMetrics);
  }

  recordIgnored(fromToolId: string, toToolIds: readonly string[], nowMs = Date.now()): void {
    if (toToolIds.length === 0) return;
    const fromSlug = resolveCanonicalToolId(fromToolId);
    const nextTransitions = { ...this.state().transitions };

    for (const rawTo of toToolIds) {
      const toSlug = resolveCanonicalToolId(rawTo);
      if (!fromSlug || !toSlug) continue;
      const key = buildPairKey(fromSlug, toSlug);
      const existing = this.getOrCreatePair(nextTransitions[key], fromSlug, toSlug, nowMs);
      nextTransitions[key] = {
        ...existing,
        ignoredCount: existing.ignoredCount + 1,
        lastUpdatedAt: nowMs,
      };
    }

    const nextMetrics: SuggestionMetricsSummary = {
      ...this.state().metrics,
      totalIgnored: this.state().metrics.totalIgnored + toToolIds.length,
    };

    this.persistTransitionsAndMetrics(nextTransitions, nextMetrics);
  }

  dismissSuggestion(
    fromToolId: string,
    toToolId: string,
    mode: SuggestionDismissMode = 'session',
    nowMs = Date.now()
  ): void {
    const fromSlug = resolveCanonicalToolId(fromToolId);
    const toSlug = resolveCanonicalToolId(toToolId);
    if (!fromSlug || !toSlug) return;

    const key = buildPairKey(fromSlug, toSlug);

    // Always exclude in current session
    const nextSessionSet = new Set(this.sessionDismissed());
    nextSessionSet.add(key);
    this.sessionDismissed.set(nextSessionSet);
    this.saveSessionDismissed(nextSessionSet);

    const nextTransitions = { ...this.state().transitions };
    const existing = this.getOrCreatePair(nextTransitions[key], fromSlug, toSlug, nowMs);
    nextTransitions[key] = {
      ...existing,
      dismissedCount: existing.dismissedCount + 1,
      notUsefulCount: existing.notUsefulCount + (mode === 'not_useful' ? 1 : 0),
      lastUpdatedAt: nowMs,
    };

    let nextBlocked = this.state().blockedPairs;
    if (mode === 'never') {
      nextBlocked = { ...nextBlocked, [key]: nowMs };
      this.storage.setItem(SUGGESTION_STORAGE_KEYS.blockedPairs, nextBlocked);
    }

    const nextMetrics: SuggestionMetricsSummary = {
      ...this.state().metrics,
      totalDismissed: this.state().metrics.totalDismissed + 1,
      totalNotUseful: this.state().metrics.totalNotUseful + (mode === 'not_useful' ? 1 : 0),
      totalBlocked: this.state().metrics.totalBlocked + (mode === 'never' ? 1 : 0),
    };

    this.persistTransitionsAndMetrics(nextTransitions, nextMetrics, nextBlocked);
  }

  clearSuggestionData(): void {
    this.storage.removeItem(SUGGESTION_STORAGE_KEYS.completions);
    this.storage.removeItem(SUGGESTION_STORAGE_KEYS.transitions);
    this.storage.removeItem(SUGGESTION_STORAGE_KEYS.usage);
    this.storage.removeItem(SUGGESTION_STORAGE_KEYS.blockedPairs);
    this.storage.removeItem(SUGGESTION_STORAGE_KEYS.interests);
    this.storage.removeItem(SUGGESTION_STORAGE_KEYS.metrics);

    this.clearSessionStorageKey(SUGGESTION_STORAGE_KEYS.sessionDismissed);
    this.clearSessionStorageKey(SUGGESTION_STORAGE_KEYS.sessionChain);

    const enabled = this.state().enabled;
    this.sessionDismissed.set(new Set());
    this.sessionChain.set([]);
    this.state.set({
      ...createEmptySuggestionState(),
      enabled,
    });
  }

  private getOrCreatePair(
    existing: PairTransitionSignal | undefined,
    fromToolId: string,
    toToolId: string,
    nowMs: number
  ): PairTransitionSignal {
    return (
      existing ?? {
        fromToolId,
        toToolId,
        acceptedCount: 0,
        ignoredCount: 0,
        dismissedCount: 0,
        notUsefulCount: 0,
        lastUpdatedAt: nowMs,
      }
    );
  }

  private persistTransitionsAndMetrics(
    transitions: Record<string, PairTransitionSignal>,
    metrics: SuggestionMetricsSummary,
    blockedPairs?: Record<string, number>
  ): void {
    const prunedTransitions = this.capTransitions(transitions);
    this.storage.setItem(SUGGESTION_STORAGE_KEYS.transitions, prunedTransitions);
    this.storage.setItem(SUGGESTION_STORAGE_KEYS.metrics, metrics);

    this.state.update((prev) => ({
      ...prev,
      transitions: prunedTransitions,
      metrics,
      blockedPairs: blockedPairs ?? prev.blockedPairs,
    }));
  }

  private capTransitions(
    transitions: Record<string, PairTransitionSignal>
  ): Record<string, PairTransitionSignal> {
    const entries = Object.entries(transitions);
    if (entries.length <= SUGGESTION_WEIGHTS.maxPairRecords) {
      return transitions;
    }
    entries.sort((a, b) => b[1].lastUpdatedAt - a[1].lastUpdatedAt);
    return Object.fromEntries(entries.slice(0, SUGGESTION_WEIGHTS.maxPairRecords));
  }

  private resolveDeviceType(): SuggestionDeviceType {
    if (!this.responsive) return 'desktop';
    if (this.responsive.isPhone()) return 'mobile';
    if (this.responsive.isTabletPortrait() || this.responsive.isTabletLandscape()) {
      return 'tablet';
    }
    return 'desktop';
  }

  private loadState(): SuggestionStoreState {
    const enabledRaw = this.storage.getItem<boolean>(SUGGESTION_STORAGE_KEYS.enabled, true);
    const completionsRaw = this.storage.getItem<ToolCompletionSignal[]>(
      SUGGESTION_STORAGE_KEYS.completions,
      []
    );
    const transitionsRaw = this.storage.getItem<Record<string, PairTransitionSignal>>(
      SUGGESTION_STORAGE_KEYS.transitions,
      {}
    );
    const usageRaw = this.storage.getItem<Record<string, ToolUsageSignal>>(
      SUGGESTION_STORAGE_KEYS.usage,
      {}
    );
    const blockedRaw = this.storage.getItem<Record<string, number>>(
      SUGGESTION_STORAGE_KEYS.blockedPairs,
      {}
    );
    const interestsRaw = this.storage.getItem<string[]>(
      SUGGESTION_STORAGE_KEYS.interests,
      []
    );
    const metricsRaw = this.storage.getItem<SuggestionMetricsSummary>(
      SUGGESTION_STORAGE_KEYS.metrics,
      createEmptyMetrics()
    );

    const cutoffMs = Date.now() - SUGGESTION_WEIGHTS.usageWindowDays * MS_PER_DAY;
    const completions = Array.isArray(completionsRaw)
      ? completionsRaw.filter((c) => c && typeof c.timestamp === 'number' && c.timestamp >= cutoffMs)
      : [];

    return {
      enabled: enabledRaw !== false,
      completions,
      transitions: transitionsRaw && typeof transitionsRaw === 'object' ? transitionsRaw : {},
      usage: usageRaw && typeof usageRaw === 'object' ? usageRaw : {},
      blockedPairs: blockedRaw && typeof blockedRaw === 'object' ? blockedRaw : {},
      interests: Array.isArray(interestsRaw) ? interestsRaw : [],
      metrics: metricsRaw && typeof metricsRaw === 'object'
        ? { ...createEmptyMetrics(), ...metricsRaw }
        : createEmptyMetrics(),
    };
  }

  private loadSessionDismissed(): Set<string> {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const raw = window.sessionStorage.getItem(SUGGESTION_STORAGE_KEYS.sessionDismissed);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return new Set(parsed.filter((x): x is string => typeof x === 'string'));
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return new Set();
  }

  private saveSessionDismissed(set: Set<string>): void {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(
          SUGGESTION_STORAGE_KEYS.sessionDismissed,
          JSON.stringify(Array.from(set))
        );
      }
    } catch {
      // Ignore storage access errors
    }
  }

  private loadSessionChain(): string[] {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const raw = window.sessionStorage.getItem(SUGGESTION_STORAGE_KEYS.sessionChain);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.filter((x): x is string => typeof x === 'string');
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return [];
  }

  private appendToSessionChain(toolId: string): void {
    const current = this.sessionChain();
    if (current[current.length - 1] === toolId) return;

    const next = [...current, toolId].slice(-SUGGESTION_WEIGHTS.maxSessionChainEntries);
    this.sessionChain.set(next);
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(
          SUGGESTION_STORAGE_KEYS.sessionChain,
          JSON.stringify(next)
        );
      }
    } catch {
      // Ignore storage access errors
    }
  }

  private clearSessionStorageKey(key: string): void {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors
    }
  }
}
