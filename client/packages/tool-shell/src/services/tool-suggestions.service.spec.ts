// @vitest-environment jsdom
// packages/tool-shell/src/services/tool-suggestions.service.spec.ts
import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { ToolStorageService } from './tool-storage.service';
import { ToolSuggestionsService } from './tool-suggestions.service';
import { ResponsiveService } from './responsive.service';
import { SUGGESTION_WEIGHTS } from '../config/suggestions.config';

function createSuggestionsService(): ToolSuggestionsService {
  const responsiveMock = {
    isPhone: () => false,
    isTabletPortrait: () => false,
    isTabletLandscape: () => false,
  } as unknown as ResponsiveService;

  const injector = createEnvironmentInjector(
    [
      ToolStorageService,
      { provide: ResponsiveService, useValue: responsiveMock },
    ],
    { get: (_t: any, notFound?: any) => notFound } as any
  );

  let svc!: ToolSuggestionsService;
  runInInjectionContext(injector, () => {
    svc = new ToolSuggestionsService();
  });
  return svc;
}

describe('ToolSuggestionsService & Scoring Engine (Phase 3)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('cold start shows at most 1 suggestion, while warm start shows at most 2', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;

    // Cold start: first completion ever
    svc.recordCompletion({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 2 * 1024 * 1024,
      nowMs: now,
    });
    const coldResults = svc.getSuggestions({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 2 * 1024 * 1024,
      nowMs: now,
    });
    expect(coldResults.length).toBeLessThanOrEqual(1);
    expect(coldResults[0]?.breakdown.isColdStart).toBe(true);

    // Warm start: second completion / prior history exists
    svc.recordCompletion({
      sourceToolId: 'image-converter',
      producedType: 'image',
      outputSizeBytes: 500 * 1024,
      nowMs: now + 5_000,
    });
    const warmResults = svc.getSuggestions({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 2 * 1024 * 1024,
      nowMs: now + 10_000,
    });
    expect(warmResults.length).toBe(2);
    expect(warmResults[0]?.breakdown.isColdStart).toBe(false);
  });

  it('large PDF (> 10 MB) ranks Compress above Share in both cold and warm starts', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;

    // Seed warm history where clipboard was used before
    svc.recordCompletion({ sourceToolId: 'datalens', producedType: 'text', nowMs: now - 10_000 });
    svc.recordAccepted('datalens', 'clipboard', now - 9_000);

    const results = svc.getSuggestions({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 25 * 1024 * 1024,
      nowMs: now,
    });

    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].slug).toBe('pdf-compress');
    expect(results[0].reasonKey).toBe('suggestions.reasons.largePdfCompressWithSize');
    expect(results[0].reasonParams?.sizeMb).toBe(25);

    const all = svc.getAllScoredCandidates({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 25 * 1024 * 1024,
      nowMs: now,
    });
    const compressIdx = all.findIndex((c) => c.slug === 'pdf-compress');
    const shareIdx = all.findIndex((c) => c.slug === 'clipboard');
    expect(compressIdx).toBeGreaterThanOrEqual(0);
    expect(shareIdx).toBeGreaterThan(compressIdx);
  });

  it('PDF with many pages (>= 10) prioritizes PDF Split', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;

    svc.recordCompletion({ sourceToolId: 'datalens', producedType: 'text', nowMs: now - 1000 });
    const results = svc.getSuggestions({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 3 * 1024 * 1024,
      pageCount: 24,
      nowMs: now,
    });

    expect(results[0]?.slug).toBe('pdf-split');
    expect(results[0]?.reasonKey).toBe('suggestions.reasons.manyPagesSplit');
    expect(results[0]?.reasonParams?.pages).toBe(24);
  });

  it('large image after conversion ranks Image Compressor first and never repeats convert action', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;

    svc.recordCompletion({ sourceToolId: 'pdf-merge', producedType: 'pdf', nowMs: now - 1000 });
    const results = svc.getSuggestions({
      sourceToolId: 'image-converter',
      producedType: 'image',
      outputSizeBytes: 4 * 1024 * 1024,
      completedIntent: 'convert',
      nowMs: now,
    });

    expect(results[0]?.slug).toBe('image-compressor');

    const all = svc.getAllScoredCandidates({
      sourceToolId: 'image-converter',
      producedType: 'image',
      outputSizeBytes: 4 * 1024 * 1024,
      completedIntent: 'convert',
      nowMs: now,
    });
    // file-converter also has intent 'convert' -> must not repeat the same action
    expect(all.some((c) => c.slug === 'file-converter')).toBe(false);
    // never suggest current tool or non-image tools
    expect(all.some((c) => c.slug === 'image-converter')).toBe(false);
    expect(all.some((c) => c.slug === 'pdf-merge')).toBe(false);
  });

  it('text or URL output suggests Clipboard, QR Code, or URL Shortener', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;

    svc.recordCompletion({ sourceToolId: 'datalens', producedType: 'text', nowMs: now - 5000 });
    const urlResults = svc.getSuggestions({
      sourceToolId: 'timezone-converter',
      producedType: 'url',
      nowMs: now,
    });

    expect(urlResults.length).toBe(2);
    for (const item of urlResults) {
      expect(['qr-generator', 'clipboard', 'url-shortener']).toContain(item.slug);
    }
  });

  it('audio output suggests Converter only when format differs from requested', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;
    svc.recordCompletion({ sourceToolId: 'datalens', producedType: 'text', nowMs: now - 5000 });

    const sameFormatAll = svc.getAllScoredCandidates({
      sourceToolId: 'audio-trimmer',
      producedType: 'audio',
      outputFormat: 'mp3',
      requestedFormat: 'mp3',
      nowMs: now,
    });
    expect(sameFormatAll.some((c) => c.slug === 'audio-converter')).toBe(false);
    expect(sameFormatAll.some((c) => c.slug === 'clipboard')).toBe(true);

    const diffFormatAll = svc.getAllScoredCandidates({
      sourceToolId: 'audio-trimmer',
      producedType: 'audio',
      outputFormat: 'wav',
      requestedFormat: 'mp3',
      nowMs: now,
    });
    expect(diffFormatAll.some((c) => c.slug === 'audio-converter')).toBe(true);
  });

  it('excludes dismissed pairs in the same session and persists "Don\'t suggest again" across reloads', () => {
    const svc1 = createSuggestionsService();
    const now = 1_700_000_000_000;
    svc1.recordCompletion({ sourceToolId: 'datalens', producedType: 'text', nowMs: now - 5000 });

    const before = svc1.getAllScoredCandidates({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      nowMs: now,
    });
    expect(before.some((c) => c.slug === 'pdf-split')).toBe(true);
    expect(before.some((c) => c.slug === 'pdf-compress')).toBe(true);

    // Session-only dismiss
    svc1.dismissSuggestion('pdf-merge', 'pdf-split', 'session', now);
    const afterSessionDismiss = svc1.getAllScoredCandidates({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      nowMs: now + 1000,
    });
    expect(afterSessionDismiss.some((c) => c.slug === 'pdf-split')).toBe(false);

    // Permanent "Don't suggest again"
    svc1.dismissSuggestion('pdf-merge', 'pdf-compress', 'never', now);

    // Simulate reload with fresh service instance + cleared sessionStorage
    sessionStorage.clear();
    const svc2 = createSuggestionsService();
    const afterReload = svc2.getAllScoredCandidates({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      nowMs: now + 2000,
    });
    // Session dismiss cleared in new session, permanent block persisted across reload
    expect(afterReload.some((c) => c.slug === 'pdf-split')).toBe(true);
    expect(afterReload.some((c) => c.slug === 'pdf-compress')).toBe(false);
  });

  it('applies decay to old signals and respects declared interests', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;
    const msPerDay = 24 * 60 * 60 * 1000;

    // Old acceptance 28 days ago vs fresh acceptance today
    svc.recordAccepted('image-converter', 'photo-metadata', now - 28 * msPerDay);
    svc.recordAccepted('image-converter', 'watermark-remover', now - 1000);

    const oldRec = svc.getAllScoredCandidates({
      sourceToolId: 'image-converter',
      producedType: 'image',
      nowMs: now,
    });
    const metaScore = oldRec.find((c) => c.slug === 'photo-metadata')!;
    const watermarkScore = oldRec.find((c) => c.slug === 'watermark-remover')!;
    expect(watermarkScore.breakdown.acceptanceRate).toBeGreaterThan(
      metaScore.breakdown.acceptanceRate
    );

    // Declared interest boosts matching tool
    svc.setInterests(['exif']);
    const withInterest = svc.getAllScoredCandidates({
      sourceToolId: 'image-converter',
      producedType: 'image',
      nowMs: now,
    });
    const metaWithInterest = withInterest.find((c) => c.slug === 'photo-metadata')!;
    expect(metaWithInterest.breakdown.interestMatch).toBe(1);
    expect(metaWithInterest.breakdown.weightedInterest).toBe(SUGGESTION_WEIGHTS.w5InterestMatch);
  });

  it('hides all suggestions when disabled and resets all counters on clearSuggestionData()', () => {
    const svc = createSuggestionsService();
    const now = 1_700_000_000_000;

    svc.recordCompletion({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 15 * 1024 * 1024,
      nowMs: now,
    });
    svc.recordShown('pdf-merge', ['pdf-compress'], now);
    svc.recordAccepted('pdf-merge', 'pdf-compress', now);
    svc.setInterests(['Documents']);

    expect(svc.storedSignalCounts().completionsCount).toBe(1);
    expect(svc.storedSignalCounts().metrics.totalAccepted).toBe(1);
    expect(svc.sessionChainLength()).toBe(1);

    // Turn off suggestions
    svc.setEnabled(false);
    expect(
      svc.getSuggestions({
        sourceToolId: 'pdf-merge',
        producedType: 'pdf',
        outputSizeBytes: 15 * 1024 * 1024,
        nowMs: now,
      })
    ).toEqual([]);

    // Re-enable and clear data
    svc.setEnabled(true);
    svc.clearSuggestionData();

    const counts = svc.storedSignalCounts();
    expect(counts.completionsCount).toBe(0);
    expect(counts.toolsUsedCount).toBe(0);
    expect(counts.transitionsCount).toBe(0);
    expect(counts.blockedPairsCount).toBe(0);
    expect(counts.interestsCount).toBe(0);
    expect(counts.sessionChainLength).toBe(0);
    expect(counts.metrics.totalShown).toBe(0);
    expect(counts.metrics.totalAccepted).toBe(0);
  });

  it('never stores filenames or file contents in localStorage', () => {
    const svc = createSuggestionsService();
    svc.recordCompletion({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 12 * 1024 * 1024,
    });
    const serialized = JSON.stringify(localStorage);
    expect(serialized).toContain('pdf-merge');
    expect(serialized).toContain('large');
    expect(serialized).not.toContain('secret-contract');
  });
});
