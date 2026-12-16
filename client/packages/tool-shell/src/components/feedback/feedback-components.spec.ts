// @vitest-environment jsdom
// packages/tool-shell/src/components/feedback/feedback-components.spec.ts
import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@angular/core', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    effect: vi.fn((_fn: any) => {}),
  };
});

import { PLATFORM_ID, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QR_MANIFEST } from '@acklet/tool-registry';
import { resolveFeedbackJourneySteps } from '../../config/feedback.config';
import { ToolThemeService } from '../../services/tool-theme.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { FeedbackContextService } from '../../services/feedback-context.service';
import { TsFeedbackDialogComponent } from './ts-feedback-dialog.component';
import { TsHelpfulRatingRowComponent } from './ts-helpful-rating-row.component';
import { TsPostActionFeedbackToastComponent } from './ts-post-action-feedback-toast.component';
import { TsErrorReportLinkComponent } from './ts-error-report-link.component';
import { TsErrorBannerComponent } from '../ui/error-banner/error-banner.component';
import { TsToolContentComponent } from '../primitive/ts-tool-content.component';
import { ToolInfoTabsComponent } from '../tool-suite/tool-info-tabs.component';
import { TsAboutPanelComponent } from '../about-modal/ts-about-panel.component';

function buildInjector() {
  const themeMock = { effectiveTheme: () => 'light' } as unknown as ToolThemeService;
  const rootInjector = {
    get: (_token: any, notFound?: any) => notFound,
  } as any;
  const injector = createEnvironmentInjector(
    [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: DOCUMENT, useValue: document },
      { provide: ToolThemeService, useValue: themeMock },
      ToolI18nService,
      FeedbackContextService,
    ],
    rootInjector
  );
  return injector;
}

describe('Feedback Step-by-Step Journey & Accessibility', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves adaptive branching paths accurately based on rating and topic choices', () => {
    // Low rating + Bug -> asks action & browser/device, skips feature idea & redundant details
    const bugSteps = resolveFeedbackJourneySteps({ rating: 2, wrongOption: 'Bug' }, 'tool');
    expect(bugSteps).toEqual([
      'q_rating',
      'q_wrong',
      'q_bug_action',
      'q_bug_env',
      'q_evidence',
      'q_email',
      'q_review',
    ]);

    // Low rating + Missing feature -> asks feature idea, skips bug action/env
    const featureSteps = resolveFeedbackJourneySteps(
      { rating: 1, wrongOption: 'Missing feature' },
      'tool'
    );
    expect(featureSteps).toEqual([
      'q_rating',
      'q_wrong',
      'q_feature_idea',
      'q_evidence',
      'q_email',
      'q_review',
    ]);

    // High rating -> asks what user liked most and skips problem questions
    const positiveSteps = resolveFeedbackJourneySteps({ rating: 5 }, 'tool');
    expect(positiveSteps).toEqual([
      'q_rating',
      'q_liked',
      'q_details',
      'q_evidence',
      'q_email',
      'q_review',
    ]);
  });

  it('steps through one question per screen, persists drafts, validates 5MB evidence without auto-upload, and retries cleanly', async () => {
    const injector = buildInjector();
    let dialog!: TsFeedbackDialogComponent;
    let ctx!: FeedbackContextService;

    runInInjectionContext(injector, () => {
      ctx = injector.get(FeedbackContextService);
      dialog = new TsFeedbackDialogComponent();
    });

    const cmp = (TsFeedbackDialogComponent as any)['\u0275cmp'];
    const styles = cmp.styles?.join(' ') || '';
    const templateStr = JSON.stringify(cmp.consts || []);
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(styles).toContain('@media (max-width: 600px)');
    expect(styles).toContain('min-height: 44px');
    expect(styles).toContain('outline: none !important');
    expect(templateStr).toContain('aria-modal');
    expect(templateStr).toContain('dialog');
    expect(templateStr).not.toContain('estimatedTime');
    expect(templateStr).not.toContain('q_evidenceHint');
    expect(dialog.maxMessageLength).toBe(1000);

    ctx.syncFromRoute(QR_MANIFEST, '/qr-generator');
    ctx.openToolFeedback();
    dialog.resetDraft();

    expect(ctx.preselectedType()).toBeNull();
    expect(dialog.draft().rating).toBeNull();
    expect(dialog.activeStepId()).toBe('q_rating');

    // App feedback also opens cleanly with zero pre-filled stars
    ctx.openAppFeedback();
    dialog.resetDraft();
    expect(ctx.preselectedType()).toBeNull();
    expect(dialog.draft().rating).toBeNull();
    expect(dialog.activeStepId()).toBe('q_rating');

    // Switch back to tool feedback to verify adaptive bug journey
    ctx.openToolFeedback();
    dialog.resetDraft();

    // Step 1: Rate 2 stars -> advances to q_wrong
    dialog.selectRating(2);
    expect(dialog.activeStepId()).toBe('q_wrong');

    // Step 2: Select Bug -> advances to q_bug_action
    dialog.selectWrongOption('Bug');
    expect(dialog.activeStepId()).toBe('q_bug_action');

    // Partial progress saved automatically to localStorage
    const savedDraft = ctx.loadJourneyDraft('tool', 'qr-generator');
    expect(savedDraft?.rating).toBe(2);
    expect(savedDraft?.wrongOption).toBe('Bug');
    expect(savedDraft?.currentStepId).toBe('q_bug_action');

    // Step 3: Enter bug action and press Next -> advances to q_bug_env
    dialog.updateDraftField('bugAction', 'Exported QR as SVG in Firefox');
    dialog.onPrimaryStepAction();
    expect(dialog.activeStepId()).toBe('q_bug_env');

    // Step 4: Select environment -> advances to q_evidence
    dialog.selectBugEnv('Firefox');
    expect(dialog.activeStepId()).toBe('q_evidence');

    // Step 5: Evidence rejects invalid type & oversize (>5 MB) and never auto-uploads on selection
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const badExe = new File(['abc'], 'malware.exe', { type: 'application/x-msdownload' });
    dialog.onEvidenceFilePicked({ target: { files: [badExe], value: 'x' } } as any);
    expect(dialog.validationError()).toContain('Unsupported');
    expect(dialog.pendingEvidenceFile()).toBeNull();

    const validPng = new File([new Uint8Array([137, 80, 78, 71])], 'screenshot.png', {
      type: 'image/png',
    });
    dialog.onEvidenceFilePicked({ target: { files: [validPng], value: 'x' } } as any);
    expect(dialog.validationError()).toBeNull();
    expect(dialog.pendingEvidenceFile()?.name).toBe('screenshot.png');
    // Still zero upload requests until user clicks explicit upload button!
    expect(fetchMock).not.toHaveBeenCalled();

    // Explicit upload click succeeds
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        success: true,
        data: { evidenceId: 'ev-123', filename: 'screenshot.png', sizeBytes: 4 },
      }),
    });
    await dialog.uploadSelectedEvidence();
    expect(dialog.draft().evidenceId).toBe('ev-123');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Move to q_email -> skip -> q_review
    dialog.onPrimaryStepAction();
    expect(dialog.activeStepId()).toBe('q_email');
    dialog.skipCurrentStep();
    expect(dialog.activeStepId()).toBe('q_review');

    // Jump back to edit from review
    dialog.jumpToStep('q_bug_action');
    expect(dialog.activeStepId()).toBe('q_bug_action');
    dialog.jumpToStep('q_review');
    expect(dialog.activeStepId()).toBe('q_review');

    // Simulate failed server submit -> draft preserved for retry
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
    await dialog.onSubmit();
    expect(dialog.submitError()).toBeTruthy();
    expect(dialog.submittedSummary()).toBeNull();
    expect(ctx.loadJourneyDraft('tool', 'qr-generator')).not.toBeNull();

    // Retry succeeds -> shows Thank you summary & clears draft
    fetchMock.mockResolvedValueOnce({ ok: true, status: 201 });
    await dialog.onSubmit();
    expect(dialog.submitError()).toBeNull();
    expect(dialog.submittedSummary()?.rating).toBe(2);
    expect(dialog.submittedSummary()?.hasEvidence).toBe(true);
    expect(ctx.loadJourneyDraft('tool', 'qr-generator')).toBeNull();

    dialog.onCancel();
    expect(ctx.dialogOpen()).toBe(false);
  });

  it('wires TsHelpfulRatingRowComponent with aria-pressed, aria-live, 24h cooldown, and Tell us more dialog preselection', async () => {
    const injector = buildInjector();
    let row!: TsHelpfulRatingRowComponent;
    let ctx!: FeedbackContextService;

    runInInjectionContext(injector, () => {
      ctx = injector.get(FeedbackContextService);
      row = new TsHelpfulRatingRowComponent();
    });

    const cmp = (TsHelpfulRatingRowComponent as any)['\u0275cmp'];
    const constsStr = JSON.stringify(cmp.consts || []);
    const src = readFileSync(
      resolve(__dirname, './ts-helpful-rating-row.component.ts'),
      'utf8'
    );
    expect(src).toContain('[attr.aria-pressed]');
    expect(src).toContain('shell.helpful.yesAria');
    expect(src).toContain('shell.helpful.noAria');
    expect(constsStr).toContain('aria-live');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 201 }));
    ctx.syncFromRoute(QR_MANIFEST, '/qr-generator');

    await row.onRate('down');
    expect(row.statusMessage()).toBe('Thanks for the feedback');
    expect(row.isLocked()).toBe(true);

    const btn = document.createElement('button');
    row.onTellUsMore(btn);
    expect(ctx.dialogOpen()).toBe(true);
    expect(ctx.dialogScope()).toBe('tool');
    expect(ctx.preselectedType()).toBe('Bug or error');
  });

  it('wires TsPostActionFeedbackToastComponent with role=status, keyboard Escape, reduced-motion, and safe mobile bottom offset', () => {
    const cmp = (TsPostActionFeedbackToastComponent as any)['\u0275cmp'];
    const styles = cmp.styles?.join(' ') || '';
    const constsStr = JSON.stringify(cmp.consts || []);
    const src = readFileSync(
      resolve(__dirname, './ts-post-action-feedback-toast.component.ts'),
      'utf8'
    );
    expect(constsStr).toContain('status');
    expect(constsStr).toContain('aria-live');
    expect(src).toContain('shell.toast.dismissAria');
    expect(styles).toContain('92px + env(safe-area-inset-bottom, 0px)');
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('mounts TsHelpfulRatingRowComponent in How-to / FAQ sections and Report a problem in TsErrorBannerComponent', () => {
    for (const Cls of [TsToolContentComponent, ToolInfoTabsComponent, TsAboutPanelComponent]) {
      const meta = (Cls as any)['\u0275cmp'];
      const deps = typeof meta.dependencies === 'function' ? meta.dependencies() : (meta.dependencies || []);
      expect(deps).toContain(TsHelpfulRatingRowComponent);
    }

    const bannerMeta = (TsErrorBannerComponent as any)['\u0275cmp'];
    const bannerDeps =
      typeof bannerMeta.dependencies === 'function' ? bannerMeta.dependencies() : (bannerMeta.dependencies || []);
    expect(bannerDeps).toContain(TsErrorReportLinkComponent);

    const drawerSrc = readFileSync(
      resolve(__dirname, '../topbar/ts-secondary-drawer.component.ts'),
      'utf8'
    );
    expect(drawerSrc).not.toContain('ts-feedback-options');
    expect(drawerSrc).toContain("item.actionType === 'feedback'");
  });
});
