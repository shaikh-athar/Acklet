// @vitest-environment jsdom
// packages/tool-shell/src/services/feedback-context.service.spec.ts
import '@angular/compiler';
import { PLATFORM_ID, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QR_MANIFEST } from '@acklet/tool-registry';
import {
  FEEDBACK_LIMITS,
  FEEDBACK_PRIVACY_COPY,
  FEEDBACK_STORAGE_KEYS,
  FEEDBACK_VARIANTS,
} from '../config/feedback.config';
import { ToolThemeService } from './tool-theme.service';
import { ToolI18nService } from './tool-i18n.service';
import {
  FeedbackContextService,
  resolveFeedbackContextFromRoute,
} from './feedback-context.service';
import { SECONDARY_DRAWER_ITEMS } from '../components/topbar/ts-secondary-drawer.config';

function createFeedbackService(): FeedbackContextService {
  const themeMock = { effectiveTheme: () => 'dark' } as unknown as ToolThemeService;
  const injector = createEnvironmentInjector(
    [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: DOCUMENT, useValue: document },
      { provide: ToolThemeService, useValue: themeMock },
      ToolI18nService,
    ],
    { get: (_t: any, notFound?: any) => notFound } as any
  );

  let svc!: FeedbackContextService;
  runInInjectionContext(injector, () => {
    svc = new FeedbackContextService();
  });
  return svc;
}

describe('Feedback System Unit & Scope Verification', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('detects scope and toolId accurately for tool, sub-tool, home, auth, and unknown routes', () => {
    const toolCtx = resolveFeedbackContextFromRoute(QR_MANIFEST, '/qr-generator?size=512#download');
    expect(toolCtx.scope).toBe('tool');
    expect(toolCtx.toolId).toBe('qr-generator');

    const subToolCtx = resolveFeedbackContextFromRoute(null, '/device-studio/webcam');
    expect(subToolCtx.scope).toBe('tool');
    expect(subToolCtx.toolId).toBe('device-studio/webcam');

    const homeCtx = resolveFeedbackContextFromRoute(null, '/');
    expect(homeCtx.scope).toBe('app');
    expect(homeCtx.toolId).toBeNull();

    const dirCtx = resolveFeedbackContextFromRoute(null, '/all-tools');
    expect(dirCtx.scope).toBe('app');
    expect(dirCtx.toolId).toBeNull();

    const authCtx = resolveFeedbackContextFromRoute(null, '/auth/login');
    expect(authCtx.scope).toBe('app');
    expect(authCtx.toolId).toBeNull();

    const unknownCtx = resolveFeedbackContextFromRoute(null, '/does-not-exist');
    expect(unknownCtx.scope).toBe('app');
    expect(unknownCtx.toolId).toBeNull();

    const disabledCtx = resolveFeedbackContextFromRoute(null, '/airvault');
    expect(disabledCtx.scope).toBe('app');
    expect(disabledCtx.toolId).toBeNull();
  });

  it('forces app scope when Feedback on Acklet is chosen from a tool page, while preserving tool page context', () => {
    const svc = createFeedbackService();
    svc.syncFromRoute(QR_MANIFEST, '/qr-generator');
    expect(svc.scope()).toBe('tool');
    expect(svc.isToolPage()).toBe(true);

    svc.openAppFeedback();
    expect(svc.dialogOpen()).toBe(true);
    expect(svc.dialogScope()).toBe('app');

    svc.closeDialog();
    svc.openToolFeedback();
    expect(svc.dialogOpen()).toBe(true);
    expect(svc.dialogScope()).toBe('tool');
    expect(svc.preselectedType()).toBeNull();
  });

  it('hides tool option flag on non-tool pages and keeps drawer config order strictly defined', () => {
    const svc = createFeedbackService();
    svc.syncFromRoute(null, '/');
    expect(svc.scope()).toBe('app');
    expect(svc.isToolPage()).toBe(false);

    expect(SECONDARY_DRAWER_ITEMS.map((item) => item.label)).toEqual([
      'Saved tools',
      'Share',
      'Languages',
      'Feedback',
      'Get help',
      'All tools',
    ]);
  });

  it('enforces 24h rating cooldown in localStorage per tool', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ success: true }) });
    vi.stubGlobal('fetch', fetchSpy);

    const svc = createFeedbackService();
    svc.syncFromRoute(QR_MANIFEST, '/qr-generator');

    expect(svc.isHelpfulCooldownActive()).toBe(false);
    const first = await svc.submitQuickRating('up', 'how-to-and-faq');
    expect(first.ok).toBe(true);
    expect(svc.isHelpfulCooldownActive()).toBe(true);

    const savedRaw = localStorage.getItem(`${FEEDBACK_STORAGE_KEYS.helpfulTimestampPrefix}qr-generator`);
    expect(Number(savedRaw)).toBeGreaterThan(0);

    // Second call during 24h cooldown does not hit backend again
    await svc.submitQuickRating('down', 'how-to-and-faq');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('enforces post-action toast 7-day, 1-per-session, and 30-day dismissal rules and ignores unconfigured events', () => {
    const svc = createFeedbackService();
    svc.syncFromRoute(QR_MANIFEST, '/qr-generator');

    // Unconfigured event does not show toast
    expect(svc.triggerSuccessEvent('page_load_dummy')).toBe(false);
    expect(svc.toastVisible()).toBe(false);

    // Real configured event opens toast
    expect(svc.triggerSuccessEvent('qr_download_success')).toBe(true);
    expect(svc.toastVisible()).toBe(true);

    // Max once per session
    expect(svc.triggerSuccessEvent('qr_download_success')).toBe(false);

    // Dismissal sets 30-day cooldown even in a fresh session instance
    svc.dismissPostActionToast();
    expect(svc.toastVisible()).toBe(false);
    const dismissedTs = localStorage.getItem(`${FEEDBACK_STORAGE_KEYS.toastDismissedPrefix}qr-generator`);
    expect(Number(dismissedTs)).toBeGreaterThan(0);

    sessionStorage.clear();
    const freshSvc = createFeedbackService();
    freshSvc.syncFromRoute(QR_MANIFEST, '/qr-generator');
    expect(freshSvc.triggerSuccessEvent('qr_download_success')).toBe(false);

    // Clear dismissal, verify 7-day shown cooldown
    localStorage.removeItem(`${FEEDBACK_STORAGE_KEYS.toastDismissedPrefix}qr-generator`);
    localStorage.setItem(
      `${FEEDBACK_STORAGE_KEYS.toastLastShownPrefix}qr-generator`,
      String(Date.now() - 1000)
    );
    expect(freshSvc.triggerSuccessEvent('qr_download_success')).toBe(false);

    // Simulate >7 days ago -> allowed
    localStorage.setItem(
      `${FEEDBACK_STORAGE_KEYS.toastLastShownPrefix}qr-generator`,
      String(Date.now() - FEEDBACK_LIMITS.postActionCooldownMs - 5000)
    );
    expect(freshSvc.triggerSuccessEvent('qr_download_success')).toBe(true);
  });

  it('pre-fills Bug or error and config errorCode only (rejecting arbitrary exception strings) and sends sanitized context', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ success: true }) });
    vi.stubGlobal('fetch', fetchSpy);

    const svc = createFeedbackService();
    svc.syncFromRoute(QR_MANIFEST, '/qr-generator');

    svc.openErrorReport('VALIDATION_FAILED');
    expect(svc.dialogScope()).toBe('tool');
    expect(svc.preselectedType()).toBe('Bug or error');
    expect(svc.attachedErrorCode()).toBe('VALIDATION_FAILED');

    // Arbitrary raw exception text must not attach
    svc.openErrorReport('TypeError: cannot read property of /secret/user/token');
    expect(svc.attachedErrorCode()).toBeNull();

    // App variant strips query string & hash
    window.history.replaceState({}, '', '/all-tools?q=secret#anchor');
    svc.openAppFeedback();
    const res = await svc.submitDialogFeedback({
      type: FEEDBACK_VARIANTS.app.typeOptions[2],
      message: 'Please add dark theme presets',
    });
    expect(res.ok).toBe(true);
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body as string);
    expect(body.scope).toBe('app');
    expect(body.pagePath).toBe('/all-tools');
    expect(body.toolId).toBeUndefined();
    expect(FEEDBACK_PRIVACY_COPY.noticeText).toContain('We store your message to improve Acklet.');
  });
});
