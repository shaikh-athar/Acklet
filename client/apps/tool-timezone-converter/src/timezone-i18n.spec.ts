// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEnvironmentInjector, DestroyRef, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { ToolI18nService } from '@acklet/tool-shell';
import { TimezoneConverterComponent } from './components/timezone-converter.component';
import { WorldClockTabComponent } from './components/world-clock/world-clock-tab.component';
import { MeetingPlannerTabComponent } from './components/meeting-planner/meeting-planner-tab.component';

const I18N_DIR = resolve(__dirname, '../../../public/assets/i18n');

describe('Time Zone Converter i18n & state preservation', () => {
  let i18n: ToolI18nService;
  let comp: TimezoneConverterComponent;
  let esDict: any;
  let jaDict: any;
  let arDict: any;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');

    esDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'es.json'), 'utf8'));
    jaDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ja.json'), 'utf8'));
    arDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ar.json'), 'utf8'));

    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: DestroyRef, useValue: { onDestroy: () => () => {} } },
        ToolI18nService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    runInInjectionContext(injector, () => {
      i18n = injector.get(ToolI18nService);
      i18n.registerDictionary('es', esDict);
      i18n.registerDictionary('ja', jaDict);
      i18n.registerDictionary('ar', arDict);
      comp = new TimezoneConverterComponent();
    });
  });

  it('reactively translates day-delta, offset labels, and child tabs while preserving user zones & inputs', async () => {
    comp.onSourceZoneChange('America/New_York');
    comp.selectedDate.set('2026-12-07');
    comp.selectedTime.set('10:00');
    comp.setFormat('12h');
    comp.naturalQuery.set('3pm tomorrow in Tokyo');

    const enKolkata = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata')!;
    expect(comp.formatDayDelta(enKolkata.dayDelta, enKolkata.dayDeltaLabel)).toBe('Same day');

    await i18n.setLocale('es');
    const esKolkata = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata')!;
    expect(comp.formatDayDelta(esKolkata.dayDelta, esKolkata.dayDeltaLabel)).toBe(esDict.timezone.convert.sameDay);
    expect(comp.formatDiffLabel(0, 'timezone.convert.sameAsSource', 'Same as source')).toBe(
      esDict.timezone.convert.sameAsSource
    );
    comp.naturalQuery.set('   ');
    comp.applyNaturalQuery();
    expect(comp.naturalError()).toBe(esDict.timezone.errors.nlEmpty);
    comp.naturalQuery.set('3pm tomorrow in Tokyo');
    // User-generated/canonical inputs remain intact
    expect(comp.sourceZone()).toBe('America/New_York');
    expect(comp.targetZones()).toContain('Asia/Kolkata');
    expect(comp.naturalQuery()).toBe('3pm tomorrow in Tokyo');
    expect(comp.selectedDate()).toBe('2026-12-07');
    expect(comp.selectedTime()).toBe('10:00');

    await i18n.setLocale('ja');
    const jaKolkata = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata')!;
    expect(comp.formatDayDelta(jaKolkata.dayDelta, jaKolkata.dayDeltaLabel)).toBe(jaDict.timezone.convert.sameDay);
    expect(jaKolkata.formattedTime).toBe('午後8:30');

    await i18n.setLocale('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(comp.t('timezone.tabs.convert', 'Convert')).toBe(arDict.timezone.tabs.convert);
    expect(i18n.intlLocale()).toBe('ar-SA');
    expect(i18n.formatDateTime('2026-12-07T10:00:00Z', { weekday: 'long' })).not.toBe(
      (() => {
        // Confirm Arabic Intl formatting differs from English
        return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(new Date('2026-12-07T10:00:00Z'));
      })()
    );
  });

  it('wires WorldClockTabComponent and MeetingPlannerTabComponent to ToolI18nService', async () => {
    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: ToolI18nService, useValue: i18n },
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    const worldClock = runInInjectionContext(injector, () => new WorldClockTabComponent());
    const planner = runInInjectionContext(injector, () => new MeetingPlannerTabComponent());

    await i18n.setLocale('es');
    expect(worldClock.t('timezone.tabs.worldClock', 'World Clock')).toBe(esDict.timezone.tabs.worldClock);
    expect(planner.t('timezone.tabs.meetingPlanner', 'Meeting Planner')).toBe(
      esDict.timezone.tabs.meetingPlanner
    );
  });
});
