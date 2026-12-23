// packages/tool-shell/src/services/feedback-context.service.ts
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { resolveToolConfig } from '@acklet/shared';
import { ToolRegistryItem } from '@acklet/tool-registry';
import {
  FEEDBACK_ALLOWED_ERROR_CODES,
  FEEDBACK_EVIDENCE_LIMITS,
  FEEDBACK_LIMITS,
  FEEDBACK_QUICK_RATING_TYPES,
  FEEDBACK_STORAGE_KEYS,
  FEEDBACK_VARIANTS,
  FeedbackErrorCode,
  FeedbackJourneyDraft,
  FeedbackQuickRating,
  FeedbackScope,
  ToolFeedbackTypeOption,
  isFeedbackErrorCodeAllowed,
  isFeedbackSuccessEventAllowed,
  resolveEvidenceEndpoint,
  resolveFeedbackEndpoint,
} from '../config/feedback.config';
import { ToolThemeService } from './tool-theme.service';
import { ToolI18nService } from './tool-i18n.service';

export interface ResolvedFeedbackContext {
  readonly scope: FeedbackScope;
  readonly toolId: string | null;
  readonly toolName: string | null;
  readonly toolIcon: string | null;
  readonly toolCategory: string | null;
  readonly toolVersion: string | null;
  readonly pagePath: string;
}

export interface FeedbackSubmitInput {
  readonly type: string;
  readonly message: string;
  readonly email?: string;
  readonly rating?: number | null;
  readonly stepAnswers?: Record<string, string | number | boolean>;
  readonly evidenceId?: string | null;
}

export interface FeedbackEvidenceUploadResult {
  readonly ok: boolean;
  readonly requiresAuth?: boolean;
  readonly evidenceId?: string;
  readonly filename?: string;
  readonly contentType?: string;
  readonly sizeBytes?: number;
  readonly message?: string;
}

export interface FeedbackApiResult {
  readonly ok: boolean;
  readonly requiresAuth?: boolean;
  readonly message: string;
}

const NON_TOOL_PATHS = new Set(['', '/', '/all-tools', '/tools', '/not-found', '/404']);

/**
 * Pure helper that resolves scope ("tool" | "app") and toolId strictly from the current route/tool config.
 */
export function resolveFeedbackContextFromRoute(
  tool: ToolRegistryItem | null | undefined,
  rawPath = '/'
): ResolvedFeedbackContext {
  const pathOnly = stripQueryAndHash(rawPath || '/');
  const lowerPath = pathOnly.toLowerCase();

  // Explicit auth/home/directory/404 routes always resolve to app scope
  if (
    NON_TOOL_PATHS.has(lowerPath) ||
    lowerPath.startsWith('/auth/') ||
    lowerPath === '/auth' ||
    lowerPath.startsWith('/about') ||
    lowerPath.startsWith('/contact')
  ) {
    return {
      scope: 'app',
      toolId: null,
      toolName: null,
      toolIcon: null,
      toolCategory: null,
      toolVersion: null,
      pagePath: pathOnly,
    };
  }

  // Extract first segment and check active tool registry (excluding disabled/hidden tools)
  const segments = lowerPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  let candidateSlug = segments[0] || '';
  if (candidateSlug === 'tools' && segments.length > 1) {
    candidateSlug = segments[1];
  } else if (candidateSlug === 'convert') {
    candidateSlug = 'file-converter';
  }

  const routeConfig = candidateSlug ? resolveToolConfig(candidateSlug) : undefined;
  const manifestActive = tool && tool.status !== 'hidden' ? tool : null;

  if (routeConfig) {
    // Support studio sub-routes like /device-studio/webcam or /color-studio/color-picker
    let resolvedToolId = routeConfig.slug;
    let resolvedName = manifestActive?.name || routeConfig.title;
    if (routeConfig.subTools && segments.length > 1) {
      const subSeg = segments[1];
      const matchedSub = routeConfig.subTools.find(
        (sub) => sub.slug === subSeg || (sub.aliases && sub.aliases.includes(subSeg))
      );
      if (matchedSub) {
        resolvedToolId = `${routeConfig.slug}/${matchedSub.slug}`;
        resolvedName = matchedSub.title;
      }
    }

    return {
      scope: 'tool',
      toolId: resolvedToolId,
      toolName: resolvedName,
      toolIcon: manifestActive?.icon || null,
      toolCategory: manifestActive?.category || routeConfig.category,
      toolVersion: manifestActive?.version || null,
      pagePath: pathOnly,
    };
  }

  if (manifestActive) {
    const manifestConfig = resolveToolConfig(manifestActive.slug);
    if (manifestConfig) {
      return {
        scope: 'tool',
        toolId: manifestConfig.slug,
        toolName: manifestActive.name,
        toolIcon: manifestActive.icon,
        toolCategory: manifestActive.category,
        toolVersion: manifestActive.version || null,
        pagePath: pathOnly,
      };
    }
  }

  // Unknown route or inactive tool -> app scope, toolId = null
  return {
    scope: 'app',
    toolId: null,
    toolName: null,
    toolCategory: null,
    toolIcon: null,
    toolVersion: null,
    pagePath: pathOnly,
  };
}

export function stripQueryAndHash(rawPath: string): string {
  const withoutHash = (rawPath || '/').split('#')[0];
  const withoutQuery = withoutHash.split('?')[0].trim();
  if (!withoutQuery) return '/';
  return withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
}

@Injectable({ providedIn: 'root' })
export class FeedbackContextService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly themeService = inject(ToolThemeService);
  private readonly i18n = inject(ToolI18nService);

  private readonly contextState = signal<ResolvedFeedbackContext>({
    scope: 'app',
    toolId: null,
    toolName: null,
    toolIcon: null,
    toolCategory: null,
    toolVersion: null,
    pagePath: '/',
  });

  readonly scope = computed<FeedbackScope>(() => this.contextState().scope);
  readonly toolId = computed<string | null>(() => this.contextState().toolId);
  readonly toolName = computed<string | null>(() => this.contextState().toolName);
  readonly toolIcon = computed<string | null>(() => this.contextState().toolIcon);
  readonly toolCategory = computed<string | null>(() => this.contextState().toolCategory);
  readonly toolVersion = computed<string | null>(() => this.contextState().toolVersion);
  readonly pagePath = computed<string>(() => this.contextState().pagePath);
  readonly isToolPage = computed<boolean>(() => this.contextState().scope === 'tool' && !!this.contextState().toolId);

  // Shared dialog state (single dialog component reads everything from this service)
  readonly dialogOpen = signal<boolean>(false);
  readonly dialogScope = signal<FeedbackScope>('app');
  readonly preselectedType = signal<string | null>(null);
  readonly attachedErrorCode = signal<FeedbackErrorCode | null>(null);

  // Helpful row state version tick so signals recompute after localStorage writes
  private readonly cooldownRevision = signal<number>(0);
  private readonly helpfulSubmittedSelection = signal<Record<string, FeedbackQuickRating>>({});

  // Post-action prompt toast state
  readonly toastVisible = signal<boolean>(false);
  readonly toastToolId = signal<string | null>(null);
  readonly toastToolName = signal<string | null>(null);
  readonly toastSubmittedRating = signal<FeedbackQuickRating | null>(null);
  readonly toastSubmitting = signal<boolean>(false);

  private sessionToastShown = false;
  private openerElement: HTMLElement | null = null;
  private toastAutoHideTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Resolves and stores feedback scope and toolId from the shell's tool input + current route pathname.
   */
  syncFromRoute(tool: ToolRegistryItem | null | undefined, explicitPathname?: string): void {
    const pathname =
      explicitPathname ??
      (isPlatformBrowser(this.platformId) && typeof window !== 'undefined'
        ? window.location.pathname
        : '/');

    const resolved = resolveFeedbackContextFromRoute(tool, pathname);
    this.contextState.set(resolved);
  }

  /**
   * Opens the shared dialog in "tool" variant (falls back to "app" if no tool is active).
   */
  openToolFeedback(options?: {
    type?: string | null;
    errorCode?: string | null;
    triggerEl?: HTMLElement | null;
  }): void {
    const ctx = this.contextState();
    if (ctx.scope !== 'tool' || !ctx.toolId) {
      this.openAppFeedback(options?.triggerEl ?? null);
      return;
    }

    this.captureOpener(options?.triggerEl);
    this.dialogScope.set('tool');

    const requestedType = options?.type ?? null;
    this.preselectedType.set(
      requestedType && FEEDBACK_VARIANTS.tool.typeOptions.includes(requestedType as ToolFeedbackTypeOption)
        ? requestedType
        : null
    );

    const candidateCode = options?.errorCode ? options.errorCode.trim().toUpperCase() : null;
    if (candidateCode && FEEDBACK_ALLOWED_ERROR_CODES.has(candidateCode as FeedbackErrorCode) && isFeedbackErrorCodeAllowed(ctx.toolId, candidateCode)) {
      this.attachedErrorCode.set(candidateCode as FeedbackErrorCode);
    } else {
      this.attachedErrorCode.set(null);
    }

    this.dialogOpen.set(true);
  }

  /**
   * Opens the shared dialog in "app" variant (always sets scope = "app", even from a tool page).
   */
  openAppFeedback(triggerEl?: HTMLElement | null): void {
    this.captureOpener(triggerEl);
    this.dialogScope.set('app');
    this.preselectedType.set(null);
    this.attachedErrorCode.set(null);
    this.dialogOpen.set(true);
  }

  openErrorReport(errorCode: string, triggerEl?: HTMLElement | null): void {
    this.openToolFeedback({
      type: 'Bug or error',
      errorCode,
      triggerEl,
    });
  }

  closeDialog(): void {
    this.dialogOpen.set(false);
    this.attachedErrorCode.set(null);
    if (isPlatformBrowser(this.platformId) && this.openerElement && typeof this.openerElement.focus === 'function') {
      const target = this.openerElement;
      this.openerElement = null;
      setTimeout(() => target.focus(), 0);
    } else {
      this.openerElement = null;
    }
  }

  isHelpfulCooldownActive(explicitToolId?: string | null): boolean {
    void this.cooldownRevision();
    const id = this.normalizeToolKey(explicitToolId ?? this.toolId());
    if (!id) return false;
    const lastTs = this.readTimestamp(`${FEEDBACK_STORAGE_KEYS.helpfulTimestampPrefix}${id}`);
    return lastTs !== null && Date.now() - lastTs < FEEDBACK_LIMITS.helpfulCooldownMs;
  }

  getHelpfulRatingForTool(explicitToolId?: string | null): FeedbackQuickRating | null {
    const id = this.normalizeToolKey(explicitToolId ?? this.toolId());
    if (!id) return null;
    return this.helpfulSubmittedSelection()[id] ?? null;
  }

  /**
   * Triggers the post-action feedback toast ONLY for an allowed real success event on the current tool,
   * respecting per-session (max 1), 7-day shown cooldown, and 30-day dismissal cooldown.
   */
  triggerSuccessEvent(eventName: string, explicitToolId?: string | null): boolean {
    const ctx = this.contextState();
    const activeToolId = explicitToolId ?? ctx.toolId;
    if (ctx.scope !== 'tool' || !activeToolId) {
      return false;
    }
    if (!isFeedbackSuccessEventAllowed(activeToolId, eventName)) {
      return false;
    }

    const baseKey = this.normalizeToolKey(activeToolId);
    if (!baseKey || !this.canShowPostActionToast(baseKey)) {
      return false;
    }

    const now = Date.now();
    this.markSessionToastShown();
    this.writeTimestamp(`${FEEDBACK_STORAGE_KEYS.toastLastShownPrefix}${baseKey}`, now);

    if (this.toastAutoHideTimer) {
      clearTimeout(this.toastAutoHideTimer);
      this.toastAutoHideTimer = null;
    }

    this.toastToolId.set(activeToolId);
    this.toastToolName.set(ctx.toolName);
    this.toastSubmittedRating.set(null);
    this.toastVisible.set(true);
    return true;
  }

  dismissPostActionToast(): void {
    const currentToastTool = this.normalizeToolKey(this.toastToolId() ?? this.toolId());
    if (currentToastTool) {
      this.writeTimestamp(`${FEEDBACK_STORAGE_KEYS.toastDismissedPrefix}${currentToastTool}`, Date.now());
    }
    if (this.toastAutoHideTimer) {
      clearTimeout(this.toastAutoHideTimer);
      this.toastAutoHideTimer = null;
    }
    this.toastVisible.set(false);
    this.toastSubmittedRating.set(null);
  }

  async submitQuickRating(
    rating: FeedbackQuickRating,
    entryPoint: 'how-to-and-faq' | 'post-action-toast',
    explicitToolId?: string | null
  ): Promise<FeedbackApiResult> {
    const ctx = this.contextState();
    const targetToolId = explicitToolId ?? ctx.toolId;
    if (ctx.scope !== 'tool' || !targetToolId) {
      return { ok: false, message: 'Quick rating is only available on tool pages.' };
    }

    const baseKey = this.normalizeToolKey(targetToolId);
    if (entryPoint === 'how-to-and-faq' && this.isHelpfulCooldownActive(targetToolId)) {
      return { ok: false, message: 'Thanks for rating recently.' };
    }

    const typeValue = FEEDBACK_QUICK_RATING_TYPES[rating];
    const body = {
      scope: 'tool' as FeedbackScope,
      toolId: targetToolId,
      toolVersion: ctx.toolVersion,
      type: typeValue,
      quickRating: rating,
      locale: this.resolveLocale(),
      theme: this.resolveTheme(),
    };

    if (entryPoint === 'post-action-toast') {
      this.toastSubmitting.set(true);
    }

    try {
      const result = await this.postFeedback(body);
      if (result.ok && baseKey) {
        this.writeTimestamp(`${FEEDBACK_STORAGE_KEYS.helpfulTimestampPrefix}${baseKey}`, Date.now());
        this.helpfulSubmittedSelection.update((prev) => ({ ...prev, [baseKey]: rating }));
        this.cooldownRevision.update((n) => n + 1);

        if (entryPoint === 'post-action-toast') {
          this.toastSubmittedRating.set(rating);
          if (this.toastAutoHideTimer) clearTimeout(this.toastAutoHideTimer);
          this.toastAutoHideTimer = setTimeout(() => {
            this.toastVisible.set(false);
            this.toastAutoHideTimer = null;
          }, 2600);
        }
      }
      return result;
    } finally {
      if (entryPoint === 'post-action-toast') {
        this.toastSubmitting.set(false);
      }
    }
  }

  async submitDialogFeedback(input: FeedbackSubmitInput): Promise<FeedbackApiResult> {
    const activeScope = this.dialogScope();
    const ctx = this.contextState();
    const trimmedMessage = (input.message || '').trim();
    const trimmedEmail = (input.email || '').trim();

    if (!trimmedMessage) {
      return { ok: false, message: 'Please enter your feedback before sending.' };
    }
    if (trimmedMessage.length > FEEDBACK_LIMITS.maxMessageLength) {
      return { ok: false, message: `Feedback must be ${FEEDBACK_LIMITS.maxMessageLength} characters or fewer.` };
    }

    const payload: Record<string, unknown> = {
      scope: activeScope,
      type: input.type,
      message: trimmedMessage,
      locale: this.resolveLocale(),
      theme: this.resolveTheme(),
    };

    if (trimmedEmail) {
      payload['email'] = trimmedEmail;
    }
    if (typeof input.rating === 'number' && Number.isFinite(input.rating)) {
      payload['rating'] = Math.min(5, Math.max(1, Math.round(input.rating)));
    }
    if (input.stepAnswers && Object.keys(input.stepAnswers).length > 0) {
      payload['stepAnswers'] = input.stepAnswers;
    }
    if (input.evidenceId) {
      payload['evidenceId'] = input.evidenceId;
    }

    if (activeScope === 'tool' && ctx.toolId) {
      payload['toolId'] = ctx.toolId;
      if (ctx.toolVersion) {
        payload['toolVersion'] = ctx.toolVersion;
      }
      if (this.attachedErrorCode()) {
        payload['errorCode'] = this.attachedErrorCode();
      }
    } else {
      // Variant "app": send current page path only (no query string, no hash)
      payload['scope'] = 'app';
      payload['pagePath'] = stripQueryAndHash(
        isPlatformBrowser(this.platformId) && typeof window !== 'undefined'
          ? window.location.pathname
          : ctx.pagePath
      );
    }

    return this.postFeedback(payload);
  }

  getDraftStorageKey(scope?: FeedbackScope, toolId?: string | null): string {
    const resolvedScope = scope ?? this.dialogScope();
    const resolvedTool = toolId !== undefined ? toolId : this.toolId();
    const suffix = resolvedScope === 'tool' && resolvedTool ? this.normalizeToolKey(resolvedTool) || 'tool' : 'app';
    return `${FEEDBACK_STORAGE_KEYS.draftPrefix}${suffix}`;
  }

  loadJourneyDraft(scope: FeedbackScope, toolId: string | null): FeedbackJourneyDraft | null {
    if (!isPlatformBrowser(this.platformId) || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage?.getItem(this.getDraftStorageKey(scope, toolId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as FeedbackJourneyDraft;
      if (!parsed || parsed.version !== 2 || parsed.scope !== scope) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  saveJourneyDraft(draft: FeedbackJourneyDraft): void {
    if (!isPlatformBrowser(this.platformId) || typeof window === 'undefined') return;
    try {
      window.localStorage?.setItem(
        this.getDraftStorageKey(draft.scope, draft.toolId),
        JSON.stringify({ ...draft, updatedAt: Date.now() })
      );
    } catch {
      // Ignore storage failures in private browsing
    }
  }

  clearJourneyDraft(scope: FeedbackScope, toolId: string | null): void {
    if (!isPlatformBrowser(this.platformId) || typeof window === 'undefined') return;
    try {
      window.localStorage?.removeItem(this.getDraftStorageKey(scope, toolId));
    } catch {
      // Ignore storage errors
    }
  }

  async uploadEvidenceFile(file: File): Promise<FeedbackEvidenceUploadResult> {
    if (file.size > FEEDBACK_EVIDENCE_LIMITS.maxBytes) {
      return { ok: false, message: this.i18n.t('shell.feedback.evidenceTooLarge') };
    }
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch(resolveEvidenceEndpoint(), {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      if (response.status === 401) {
        return {
          ok: false,
          requiresAuth: true,
          message: this.i18n.t('shell.feedback.signInRequired'),
        };
      }

      if (response.status === 429) {
        return { ok: false, message: this.i18n.t('shell.feedback.rateLimited') };
      }

      if (!response.ok) {
        return { ok: false, message: this.i18n.t('shell.feedback.evidenceUploadFailed') };
      }

      const json = (await response.json()) as {
        success?: boolean;
        data?: {
          evidenceId?: string;
          filename?: string;
          contentType?: string;
          sizeBytes?: number;
        };
      };

      if (!json?.success || !json.data?.evidenceId) {
        return { ok: false, message: this.i18n.t('shell.feedback.evidenceUploadFailed') };
      }

      return {
        ok: true,
        evidenceId: json.data.evidenceId,
        filename: json.data.filename,
        contentType: json.data.contentType,
        sizeBytes: json.data.sizeBytes,
      };
    } catch {
      return { ok: false, message: this.i18n.t('shell.feedback.evidenceUploadFailed') };
    }
  }

  private async postFeedback(payload: Record<string, unknown>): Promise<FeedbackApiResult> {
    try {
      const response = await fetch(resolveFeedbackEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        return {
          ok: false,
          requiresAuth: true,
          message: this.i18n.t('shell.feedback.signInRequired'),
        };
      }

      if (response.status === 429) {
        return {
          ok: false,
          message: this.i18n.t('shell.feedback.rateLimited'),
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          message: this.i18n.t('shell.feedback.submitFailed'),
        };
      }

      return { ok: true, message: this.i18n.t('shell.feedback.thankYouBody') };
    } catch {
      return {
        ok: false,
        message: this.i18n.t('shell.feedback.submitFailed'),
      };
    }
  }

  private canShowPostActionToast(baseKey: string): boolean {
    if (this.sessionToastShown) return false;
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      try {
        if (window.sessionStorage?.getItem(FEEDBACK_STORAGE_KEYS.sessionShownKey) === '1') {
          this.sessionToastShown = true;
          return false;
        }
      } catch {
        // Ignore storage errors
      }
    }

    const now = Date.now();
    const dismissedAt = this.readTimestamp(`${FEEDBACK_STORAGE_KEYS.toastDismissedPrefix}${baseKey}`);
    if (dismissedAt !== null && now - dismissedAt < FEEDBACK_LIMITS.postActionDismissMs) {
      return false;
    }

    const shownAt = this.readTimestamp(`${FEEDBACK_STORAGE_KEYS.toastLastShownPrefix}${baseKey}`);
    if (shownAt !== null && now - shownAt < FEEDBACK_LIMITS.postActionCooldownMs) {
      return false;
    }

    return true;
  }

  private markSessionToastShown(): void {
    this.sessionToastShown = true;
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      try {
        window.sessionStorage?.setItem(FEEDBACK_STORAGE_KEYS.sessionShownKey, '1');
      } catch {
        // Ignore storage errors
      }
    }
  }

  private captureOpener(explicitEl?: HTMLElement | null): void {
    if (explicitEl) {
      this.openerElement = explicitEl;
      return;
    }
    if (isPlatformBrowser(this.platformId) && typeof document !== 'undefined') {
      const active = document.activeElement;
      this.openerElement = active instanceof HTMLElement ? active : null;
    }
  }

  private normalizeToolKey(raw: string | null | undefined): string | null {
    if (!raw) return null;
    return raw.trim().toLowerCase().split('/')[0] || null;
  }

  private readTimestamp(key: string): number | null {
    if (!isPlatformBrowser(this.platformId) || typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage?.getItem(key);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  private writeTimestamp(key: string, value: number): void {
    if (!isPlatformBrowser(this.platformId) || typeof window === 'undefined') return;
    try {
      window.localStorage?.setItem(key, String(value));
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }

  private resolveLocale(): string {
    return this.i18n.locale() || 'en';
  }

  private resolveTheme(): 'light' | 'dark' {
    const eff = this.themeService.effectiveTheme();
    return eff === 'light' ? 'light' : 'dark';
  }
}
