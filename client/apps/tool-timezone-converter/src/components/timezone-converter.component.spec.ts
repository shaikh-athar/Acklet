// apps/tool-timezone-converter/src/components/timezone-converter.component.spec.ts
// @vitest-environment jsdom
import '@angular/compiler';
import { DestroyRef, Injector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { TimezoneConverterComponent } from './timezone-converter.component';

function createComponent(): TimezoneConverterComponent {
  localStorage.clear();
  const destroyCallbacks: Array<() => void> = [];
  const injector = Injector.create({
    providers: [
      { provide: PLATFORM_ID, useValue: 'browser' },
      {
        provide: DestroyRef,
        useValue: {
          onDestroy: (cb: () => void) => {
            destroyCallbacks.push(cb);
            return () => {};
          },
        },
      },
    ],
  });
  return runInInjectionContext(injector, () => new TimezoneConverterComponent());
}

describe('TimezoneConverterComponent (Phase 1 dry-test flows)', () => {
  it('converts 10:00 AM New York to 8:30 PM Asia/Kolkata on the same day', () => {
    const comp = createComponent();
    comp.onSourceZoneChange('America/New_York');
    comp.selectedDate.set('2026-12-07');
    comp.selectedTime.set('10:00');
    comp.setFormat('12h');

    const kolkata = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata');
    expect(kolkata).toBeDefined();
    expect(kolkata!.formattedTime).toBe('8:30 PM');
    expect(kolkata!.dayDelta).toBe(0);
    expect(kolkata!.dayDeltaLabel).toBe('Same day');
  });

  it('updates offset across a DST change date', () => {
    const comp = createComponent();
    comp.onSourceZoneChange('America/New_York');
    comp.selectedTime.set('10:00');
    comp.setFormat('12h');

    comp.selectedDate.set('2026-03-07');
    const londonBefore = comp.convertedTargets().find((t) => t.zoneId === 'Europe/London');
    expect(londonBefore?.formattedTime).toBe('3:00 PM');
    expect(londonBefore?.diffFromSourceLabel).toBe('+5h');

    comp.selectedDate.set('2026-03-15');
    const londonBetween = comp.convertedTargets().find((t) => t.zoneId === 'Europe/London');
    expect(londonBetween?.formattedTime).toBe('2:00 PM');
    expect(londonBetween?.diffFromSourceLabel).toBe('+4h');
  });

  it('swaps source and target zones while keeping the selected date', () => {
    const comp = createComponent();
    comp.onSourceZoneChange('America/New_York');
    comp.selectedDate.set('2026-03-15');
    comp.selectedTime.set('10:00');

    comp.swapWithTarget('Asia/Kolkata');

    expect(comp.sourceZone()).toBe('Asia/Kolkata');
    expect(comp.targetZones()[0]).toBe('America/New_York');
    expect(comp.selectedDate()).toBe('2026-03-15');
    expect(comp.selectedTime()).toBe('10:00');
  });

  it('toggles between 12h and 24h formats', () => {
    const comp = createComponent();
    comp.onSourceZoneChange('America/New_York');
    comp.selectedDate.set('2026-12-07');
    comp.selectedTime.set('10:00');

    comp.setFormat('24h');
    const kolkata24 = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata');
    expect(kolkata24?.formattedTime).toBe('20:30');

    comp.setFormat('12h');
    const kolkata12 = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata');
    expect(kolkata12?.formattedTime).toBe('8:30 PM');
  });

  it('adds, removes, and validates empty inputs cleanly', () => {
    const comp = createComponent();
    comp.onAddTargetZone('Asia/Kathmandu');
    expect(comp.targetZones()).toContain('Asia/Kathmandu');

    comp.removeTargetZone('Asia/Kathmandu');
    expect(comp.targetZones()).not.toContain('Asia/Kathmandu');

    comp.clearDateOrTime();
    expect(comp.sourceResolution().valid).toBe(false);
    expect(comp.sourceResolution().error).toBeDefined();
    expect(comp.convertedTargets()).toEqual([]);
  });

  it('copies the exact text shown on the converted result card', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const comp = createComponent();
    comp.onSourceZoneChange('America/New_York');
    comp.selectedDate.set('2026-12-07');
    comp.selectedTime.set('10:00');

    const kolkata = comp.convertedTargets().find((t) => t.zoneId === 'Asia/Kolkata')!;
    await comp.copyResult(kolkata);

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(kolkata.copyText);
    expect(comp.copiedZoneId()).toBe('Asia/Kolkata');
  });

  it('supports switching tabs, live World Clock updates, and reordering zones', () => {
    const comp = createComponent();
    expect(comp.activeTab()).toBe('convert');

    comp.onTabChange('clock');
    expect(comp.activeTab()).toBe('clock');

    const t1 = Date.UTC(2026, 11, 7, 15, 0, 0);
    const t2 = Date.UTC(2026, 11, 7, 15, 5, 0);
    comp.nowMs.set(t1);
    expect(comp.nowMs()).toBe(t1);
    comp.nowMs.set(t2);
    expect(comp.nowMs()).toBe(t2);

    const before = [...comp.worldClockZones()];
    comp.moveWorldClockZone({ fromIndex: 0, toIndex: 2 });
    expect(comp.worldClockZones()[2]).toBe(before[0]);

    comp.addWorldClockZone('Asia/Kathmandu');
    expect(comp.worldClockZones()).toContain('Asia/Kathmandu');
    comp.removeWorldClockZone('Asia/Kathmandu');
    expect(comp.worldClockZones()).not.toContain('Asia/Kathmandu');
  });

  it('manages Meeting Planner participants and custom working hours', () => {
    const comp = createComponent();
    comp.onTabChange('planner');
    expect(comp.activeTab()).toBe('planner');
    expect(comp.plannerParticipants().length).toBe(3);

    comp.updatePlannerHours({ zoneId: 'America/New_York', startHour: 8, endHour: 17 });
    const ny = comp.plannerParticipants().find((p) => p.zoneId === 'America/New_York');
    expect(ny?.startHour).toBe(8);
    expect(ny?.endHour).toBe(17);

    comp.addPlannerParticipant('Asia/Tokyo');
    expect(comp.plannerParticipants().some((p) => p.zoneId === 'Asia/Tokyo')).toBe(true);
    comp.removePlannerParticipant('Asia/Tokyo');
    expect(comp.plannerParticipants().some((p) => p.zoneId === 'Asia/Tokyo')).toBe(false);
  });

  it('parses natural language quick input and applies conversion state', () => {
    const comp = createComponent();
    comp.nowMs.set(Date.UTC(2026, 11, 7, 10, 0, 0));
    comp.naturalQuery.set('3pm tomorrow in Tokyo');
    comp.applyNaturalQuery();

    expect(comp.naturalError()).toBeNull();
    expect(comp.sourceZone()).toBe('Asia/Tokyo');
    expect(comp.selectedDate()).toBe('2026-12-08');
    expect(comp.selectedTime()).toBe('15:00');
  });

  it('handles keyboard shortcuts and builds shareable URLs', () => {
    const comp = createComponent();
    comp.onGlobalKeydown(new KeyboardEvent('keydown', { key: '2' }));
    expect(comp.activeTab()).toBe('clock');

    comp.onGlobalKeydown(new KeyboardEvent('keydown', { key: '1' }));
    expect(comp.activeTab()).toBe('convert');

    comp.onGlobalKeydown(new KeyboardEvent('keydown', { key: 't' }));
    expect(comp.timeFormat()).toBe('24h');

    // Should ignore shortcuts when typing inside an <input>
    const inputEl = document.createElement('input');
    const inputEvt = new KeyboardEvent('keydown', { key: 't' });
    Object.defineProperty(inputEvt, 'target', { value: inputEl });
    comp.onGlobalKeydown(inputEvt);
    expect(comp.timeFormat()).toBe('24h');

    const shareUrl = comp.buildShareUrl();
    expect(shareUrl).toContain('src=');
    expect(shareUrl).toContain('fmt=24h');
  });
});
