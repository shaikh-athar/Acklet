// @vitest-environment jsdom
// packages/tool-shell/src/components/suggestions/ts-next-step-suggestions.component.spec.ts
import '@angular/compiler';
import {
  Component,
  PLATFORM_ID,
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolStorageService } from '../../services/tool-storage.service';
import { ResponsiveService } from '../../services/responsive.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { ToolThemeService } from '../../services/tool-theme.service';
import { ToolSettingsService } from '../../services/tool-settings.service';
import { ToolSuggestionsService } from '../../services/tool-suggestions.service';
import { EcosystemSessionService } from '../../services/ecosystem-session.service';
import { EcosystemNavigationService } from '../../services/ecosystem-navigation.service';
import { FileTransferService } from '../../services/file-transfer.service';
import { ToolEventService } from '../../services/tool-event.service';
import { TsNextStepSuggestionsComponent } from './ts-next-step-suggestions.component';
import { TsSettingsModalComponent } from '../settings/ts-settings-modal.component';
import type { SuggestionResultContext } from '../../config/suggestions.config';

vi.mock('@angular/core', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    effect: vi.fn((_fn: any) => {}),
  };
});

function createTestInjector() {
  const responsiveMock = {
    isPhone: () => false,
    isTabletPortrait: () => false,
    isTabletLandscape: () => false,
  } as unknown as ResponsiveService;

  const themeMock = {
    effectiveTheme: () => 'light',
    currentTheme: () => 'light',
    reduceTransparency: () => false,
    reduceMotion: () => false,
  } as unknown as ToolThemeService;

  return createEnvironmentInjector(
    [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: DOCUMENT, useValue: document },
      { provide: ResponsiveService, useValue: responsiveMock },
      { provide: ToolThemeService, useValue: themeMock },
      ToolStorageService,
      ToolI18nService,
      ToolSettingsService,
      ToolSuggestionsService,
      ToolEventService,
      EcosystemSessionService,
      EcosystemNavigationService,
      FileTransferService,
    ],
    { get: (_t: any, notFound?: any) => notFound } as any
  );
}

describe('TsNextStepSuggestionsComponent & TsSettingsModalComponent (Phases 4-6)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows no row when resultReady is false or context is null (empty result)', () => {
    const injector = createTestInjector();
    let cmp!: TsNextStepSuggestionsComponent;

    runInInjectionContext(injector, () => {
      cmp = new TsNextStepSuggestionsComponent();
    });

    // Default signal inputs: resultReady = false, context = null
    expect(cmp.shouldRender()).toBe(false);
    expect(cmp.suggestions()).toEqual([]);

    // Even with context present, before result exists it stays hidden
    (cmp as any).context = signal<SuggestionResultContext | null>({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 25 * 1024 * 1024,
    });
    expect(cmp.shouldRender()).toBe(false);
  });

  it('renders Compress above Share for large PDF and hides when feature is disabled', () => {
    const injector = createTestInjector();
    let cmp!: TsNextStepSuggestionsComponent;
    let svc!: ToolSuggestionsService;
    let settings!: TsSettingsModalComponent;

    runInInjectionContext(injector, () => {
      svc = injector.get(ToolSuggestionsService);
      cmp = new TsNextStepSuggestionsComponent();
      settings = new TsSettingsModalComponent();
    });

    // Warm start
    svc.recordCompletion({ sourceToolId: 'datalens', producedType: 'text' });

    (cmp as any).resultReady = signal(true);
    (cmp as any).context = signal<SuggestionResultContext>({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 25 * 1024 * 1024,
      completedIntent: 'edit',
    });

    expect(cmp.shouldRender()).toBe(true);
    const list = cmp.suggestions();
    expect(list.length).toBe(2);
    expect(list[0].slug).toBe('pdf-compress');
    expect(cmp.formatReason(list[0])).toContain('25');

    // Turning suggestions off via Settings hides row immediately
    settings.toggleSuggestions();
    expect(svc.isEnabled()).toBe(false);
    expect(cmp.shouldRender()).toBe(false);
    expect(cmp.suggestions()).toEqual([]);

    // Turning back on restores row
    settings.toggleSuggestions();
    expect(cmp.shouldRender()).toBe(true);
  });

  it('preserves suggestion row and dismissed state across live language switches', async () => {
    const injector = createTestInjector();
    let cmp!: TsNextStepSuggestionsComponent;
    let svc!: ToolSuggestionsService;
    let i18n!: ToolI18nService;

    runInInjectionContext(injector, () => {
      svc = injector.get(ToolSuggestionsService);
      i18n = injector.get(ToolI18nService);
      cmp = new TsNextStepSuggestionsComponent();
    });

    i18n.registerDictionary('es', {
      suggestions: {
        heading: 'Siguiente paso sugerido',
        reasons: {
          largePdfCompressWithSize: 'El archivo pesa {{sizeMb}} MB. ¿Comprimir?',
        },
        why: {
          contextSignal: 'Sugerido por el tamaño o estructura de tu salida y tipo de entrada compatible.',
        },
      },
      tools: {
        'pdf-compress': { name: 'Comprimir PDF' },
      },
    });

    svc.recordCompletion({ sourceToolId: 'datalens', producedType: 'text' });
    (cmp as any).resultReady = signal(true);
    (cmp as any).context = signal<SuggestionResultContext>({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 25 * 1024 * 1024,
      completedIntent: 'edit',
    });

    const beforeSwitch = cmp.suggestions();
    expect(beforeSwitch[0].slug).toBe('pdf-compress');

    // Dismiss second suggestion before switching language
    const secondItem = beforeSwitch[1];
    cmp.onDismissChip(secondItem, 'session', new Event('click'));
    expect(cmp.suggestions().some((s) => s.slug === secondItem.slug)).toBe(false);

    // Switch language to Spanish -> row remains, dismissed item stays dismissed, copy localizes
    await i18n.setLocale('es', false);
    expect(cmp.shouldRender()).toBe(true);
    expect(cmp.suggestions().some((s) => s.slug === secondItem.slug)).toBe(false);
    expect(cmp.suggestions()[0].slug).toBe('pdf-compress');
    expect(i18n.t('suggestions.heading')).toBe('Siguiente paso sugerido');
    expect(cmp.formatReason(cmp.suggestions()[0])).toContain('25');
  });

  it('handles Esc on Why-this disclosure first, then Esc dismisses chip, and Settings clears all counters', () => {
    const injector = createTestInjector();
    let cmp!: TsNextStepSuggestionsComponent;
    let svc!: ToolSuggestionsService;
    let settings!: TsSettingsModalComponent;

    runInInjectionContext(injector, () => {
      svc = injector.get(ToolSuggestionsService);
      cmp = new TsNextStepSuggestionsComponent();
      settings = new TsSettingsModalComponent();
    });

    svc.recordCompletion({ sourceToolId: 'pdf-merge', producedType: 'pdf', outputSizeBytes: 25 * 1024 * 1024 });
    (cmp as any).resultReady = signal(true);
    (cmp as any).context = signal<SuggestionResultContext>({
      sourceToolId: 'pdf-merge',
      producedType: 'pdf',
      outputSizeBytes: 25 * 1024 * 1024,
    });

    const first = cmp.suggestions()[0];
    cmp.toggleWhy(first.slug);
    expect(cmp.expandedWhySlug()).toBe(first.slug);

    // First Esc closes Why-this without dismissing chip
    cmp.onEscapeChip(first, new Event('keydown'));
    expect(cmp.expandedWhySlug()).toBeNull();
    expect(cmp.suggestions().some((s) => s.slug === first.slug)).toBe(true);

    // Second Esc dismisses chip for session
    cmp.onEscapeChip(first, new Event('keydown'));
    expect(cmp.suggestions().some((s) => s.slug === first.slug)).toBe(false);

    // Settings clearSuggestionData resets all counts and displays zero counts
    settings.toggleInterest('pdf');
    expect(svc.interests()).toContain('pdf');
    settings.onClearSuggestionData();
    expect(settings.clearedFeedback()).toBe(true);
    expect(svc.storedSignalCounts().completionsCount).toBe(0);
    expect(svc.storedSignalCounts().transitionsCount).toBe(0);
    expect(svc.storedSignalCounts().interestsCount).toBe(0);
    expect(settings.formattedSignalsSummary()).toContain('0');
  });

  it('enforces responsive 360px/768px/1440px rules, 44px mobile targets, reduced-motion, and dev-only debug guard', () => {
    const src = readFileSync(
      resolve(__dirname, './ts-next-step-suggestions.component.ts'),
      'utf8'
    );

    // Zero horizontal overflow on 360px mobile, single-column base grid, auto-fit on >=640px
    expect(src).toContain('overflow-x: hidden');
    expect(src).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(src).toContain('@media (min-width: 640px)');
    expect(src).toContain('min-width: 0');

    // 44x44px mobile touch targets
    expect(src).toContain('@media (max-width: 767px)');
    expect(src).toContain('min-width: 44px');
    expect(src).toContain('min-height: 44px');

    // Respects prefers-reduced-motion and shell reduce-motion attribute
    expect(src).toContain('prefers-reduced-motion: reduce');
    expect(src).toContain('data-reduce-motion="true"');

    // Score breakdown dev UI must not be rendered in user UI
    expect(src).not.toContain('ts-sug-debug');
    expect(src).not.toContain('suggestions.debugTitle');

    // Landing page (tools-hub) renders Popular workflows strip cleanly and never ts-next-step-suggestions
    const hubSrc = readFileSync(
      resolve(__dirname, '../../hub/hub-home.component.ts'),
      'utf8'
    );
    expect(hubSrc).not.toContain('ts-next-step-suggestions');
    expect(hubSrc).toContain('POPULAR_WORKFLOWS');

    const contentSrc = readFileSync(
      resolve(__dirname, '../primitive/ts-tool-content.component.ts'),
      'utf8'
    );
    expect(contentSrc).toContain('relatedRoleGroups');
  });

  it('"Try it" hands off output File via in-memory FileTransferService and records session transition', () => {
    const injector = createTestInjector();
    let cmp!: TsNextStepSuggestionsComponent;
    let ecoSession!: EcosystemSessionService;
    let fileTransfer!: FileTransferService;
    let ecoNav!: EcosystemNavigationService;

    const navigatedTo: string[] = [];
    runInInjectionContext(injector, () => {
      ecoSession = injector.get(EcosystemSessionService);
      fileTransfer = injector.get(FileTransferService);
      ecoNav = injector.get(EcosystemNavigationService);
      ecoNav.registerHostHandler((target) => {
        navigatedTo.push(target);
        return true;
      });
      cmp = new TsNextStepSuggestionsComponent();
    });

    const outBlob = new File(['gif-bytes'], 'demo.gif', { type: 'image/gif' });
    (cmp as any).resultReady = signal(true);
    (cmp as any).outputFile = signal(outBlob);
    (cmp as any).outputFilename = signal('demo.gif');
    (cmp as any).context = signal<SuggestionResultContext>({
      sourceToolId: 'gif-maker',
      producedType: 'gif',
      outputSizeBytes: 500_000,
      completedIntent: 'convert',
    });

    const list = cmp.suggestions();
    expect(list.length).toBeLessThanOrEqual(2);
    expect(list[0].slug).toBe('image-compressor');

    cmp.onOpenChip(new MouseEvent('click'), list[0]);

    expect(navigatedTo).toEqual(['/image-compressor']);
    expect(ecoSession.transitionCounts()['gif-maker::convert::image-compressor']).toBe(1);
    const received = fileTransfer.consumePendingFiles();
    expect(received).toHaveLength(1);
    expect(received[0].name).toBe('demo.gif');
    expect(fileTransfer.pendingFiles()).toEqual([]);
  });
});
