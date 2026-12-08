// @vitest-environment jsdom
// apps/tool-timezone-converter/tests/component/timezone-converter.component.dom.spec.ts
import '@angular/compiler';
import { getTestBed, TestBed } from '@angular/core/testing';
import {
  BrowserTestingModule,
  platformBrowserTesting,
} from '@angular/platform-browser/testing';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DropdownComponent, DropdownOption } from '../../src/components/dropdown/dropdown.component';
import { TimezoneConverterComponent } from '../../src/components/timezone-converter.component';

beforeAll(() => {
  if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
  const testBed = getTestBed();
  if (!testBed.platform) {
    testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
  }
});

describe('Layer 2: DropdownComponent & Time Zone Converter Component DOM Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const sampleOptions: DropdownOption[] = [
    { value: 'alpha', label: 'Alpha', secondaryText: 'UTC+0' },
    { value: 'bravo', label: 'Bravo', secondaryText: 'UTC+1' },
    { value: 'charlie', label: 'Charlie', secondaryText: 'UTC+2' },
    { value: 'delta', label: 'Delta', secondaryText: 'UTC+3' },
  ];

  const searchableZoneOptions: DropdownOption[] = [
    { value: 'Asia/Tokyo', label: 'Tokyo', secondaryText: 'JST · UTC+9', searchText: 'Asia/Tokyo JST Japan' },
    { value: 'America/New_York', label: 'New York', secondaryText: 'EST · UTC-5', searchText: 'America/New_York EST EDT NYC' },
    { value: 'Asia/Kolkata', label: 'Kolkata', secondaryText: 'IST · UTC+5:30', searchText: 'Asia/Kolkata IST India' },
    { value: 'Europe/London', label: 'London', secondaryText: 'GMT · UTC+0', searchText: 'Europe/London GMT BST UK' },
  ];

  it('opens on click, Enter, and Space; closes on Escape and returns focus to trigger', () => {
    const fixture = TestBed.createComponent(DropdownComponent);
    fixture.componentRef.setInput('options', sampleOptions);
    fixture.componentRef.setInput('selectedValue', 'alpha');
    fixture.componentRef.setInput('ariaLabel', 'Sample picker');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const trigger = host.querySelector('[role="combobox"]') as HTMLButtonElement;
    const focusSpy = vi.spyOn(trigger, 'focus');

    expect(trigger).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    // Click opens
    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[role="listbox"]')).toBeTruthy();

    // Escape closes & returns focus
    const listbox = host.querySelector('[role="listbox"]') as HTMLElement;
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(focusSpy).toHaveBeenCalled();

    // Enter opens
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Close again then open with Space
    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('navigates options with ArrowUp/ArrowDown, Home/End, selects with Enter, and supports typeahead', () => {
    const fixture = TestBed.createComponent(DropdownComponent);
    fixture.componentRef.setInput('options', sampleOptions);
    fixture.componentRef.setInput('selectedValue', 'alpha');
    fixture.componentRef.setInput('ariaLabel', 'Keyboard picker');
    fixture.detectChanges();

    const selectedValues: string[] = [];
    fixture.componentInstance.valueSelected.subscribe((val) => selectedValues.push(val));

    const host = fixture.nativeElement as HTMLElement;
    const trigger = host.querySelector('[role="combobox"]') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const listbox = host.querySelector('[role="listbox"]') as HTMLElement;

    // ArrowDown -> Bravo (index 1)
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    let activeId = trigger.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    expect(host.querySelector(`#${activeId}`)?.textContent).toContain('Bravo');

    // End -> Delta (index 3)
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    activeId = trigger.getAttribute('aria-activedescendant');
    expect(host.querySelector(`#${activeId}`)?.textContent).toContain('Delta');

    // Home -> Alpha (index 0)
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();
    activeId = trigger.getAttribute('aria-activedescendant');
    expect(host.querySelector(`#${activeId}`)?.textContent).toContain('Alpha');

    // Typing 'c' jumps highlight to Charlie
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    fixture.detectChanges();
    activeId = trigger.getAttribute('aria-activedescendant');
    expect(host.querySelector(`#${activeId}`)?.textContent).toContain('Charlie');

    // ArrowUp -> Bravo, ArrowDown -> Charlie, Enter -> selects 'charlie'
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    fixture.detectChanges();
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();

    expect(selectedValues).toEqual(['charlie']);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('filters searchable options by city, zone id, and abbreviation and restores when cleared', () => {
    const fixture = TestBed.createComponent(DropdownComponent);
    fixture.componentRef.setInput('options', searchableZoneOptions);
    fixture.componentRef.setInput('selectedValue', 'Asia/Kolkata');
    fixture.componentRef.setInput('searchable', true);
    fixture.componentRef.setInput('ariaLabel', 'Searchable zone');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const trigger = host.querySelector('[role="combobox"]') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    const optionLabels = () =>
      Array.from(host.querySelectorAll('[role="option"] .dd-opt-label')).map((el) => el.textContent?.trim());

    expect(optionLabels()).toHaveLength(4);

    // Selected item has aria-selected="true" and check icon
    const selectedOpt = host.querySelector('[role="option"][aria-selected="true"]');
    expect(selectedOpt?.textContent).toContain('Kolkata');
    expect(selectedOpt?.querySelector('.dd-opt-check')).toBeTruthy();

    const input = host.querySelector('.dd-search-input') as HTMLInputElement;
    const setFilter = (q: string) => {
      input.value = q;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    setFilter('Tokyo');
    expect(optionLabels()).toEqual(['Tokyo']);

    setFilter('America/New_York');
    expect(optionLabels()).toEqual(['New York']);

    setFilter('IST');
    expect(optionLabels()).toEqual(['Kolkata']);

    const clearBtn = host.querySelector('.dd-clear-btn') as HTMLButtonElement;
    expect(clearBtn).toBeTruthy();
    clearBtn.click();
    fixture.detectChanges();
    expect(optionLabels()).toHaveLength(4);
  });

  it('closes DropdownComponent on outside pointerdown click', () => {
    const fixture = TestBed.createComponent(DropdownComponent);
    fixture.componentRef.setInput('options', sampleOptions);
    fixture.componentRef.setInput('selectedValue', 'alpha');
    fixture.componentRef.setInput('ariaLabel', 'Outside click picker');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const trigger = host.querySelector('[role="combobox"]') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('renders zero native <select> elements across Convert, World Clock, and Meeting Planner tabs', () => {
    const fixture = TestBed.createComponent(TimezoneConverterComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelectorAll('select').length).toBe(0);

    fixture.componentInstance.onTabChange('clock');
    fixture.detectChanges();
    expect(host.querySelectorAll('select').length).toBe(0);

    fixture.componentInstance.onTabChange('planner');
    fixture.detectChanges();
    expect(host.querySelectorAll('select').length).toBe(0);
  });

  it('swaps zones keeping date, copies exact text, updates count badges, and renders empty-state CTAs', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const fixture = TestBed.createComponent(TimezoneConverterComponent);
    fixture.detectChanges();
    const comp = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    // Count badges match default World Clock (4) and Meeting Planner (3)
    const countTexts = Array.from(host.querySelectorAll('.tzc-tab-count')).map((el) => el.textContent?.trim());
    expect(countTexts).toEqual(['4', '3']);

    // Swap keeps date
    comp.onSourceZoneChange('America/New_York');
    comp.selectedDate.set('2026-12-07');
    comp.selectedTime.set('10:00');
    fixture.detectChanges();

    const swapBtn = host.querySelector('button[aria-label="Swap source and first target zone"]') as HTMLButtonElement;
    swapBtn.click();
    fixture.detectChanges();
    expect(comp.sourceZone()).toBe('Asia/Kolkata');
    expect(comp.selectedDate()).toBe('2026-12-07');

    // Copy button copies exact converted copyText
    const targetItem = comp.convertedTargets()[0];
    const copyBtn = host.querySelector(`button[aria-label="Copy ${targetItem.city} result"]`) as HTMLButtonElement;
    copyBtn.click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(targetItem.copyText);

    // Add / remove / reorder in World Clock updates count badge
    comp.addWorldClockZone('Europe/Paris');
    fixture.detectChanges();
    expect(host.querySelectorAll('.tzc-tab-count')[0]?.textContent?.trim()).toBe('5');

    const beforeOrder = [...comp.worldClockZones()];
    comp.moveWorldClockZone({ fromIndex: 0, toIndex: 1 });
    expect(comp.worldClockZones()[0]).toBe(beforeOrder[1]);

    // Clear all Convert targets -> shows empty state with 1 clear CTA
    comp.targetZones.set([]);
    fixture.detectChanges();
    const convertEmptyBtn = host.querySelector('[hlmEmptyContent] button');
    expect(convertEmptyBtn?.textContent).toContain('Add Tokyo');

    // Clear all World Clocks -> shows empty state with Add clock CTA
    comp.worldClockZones.set([]);
    comp.onTabChange('clock');
    fixture.detectChanges();
    const clockEmptyBtn = host.querySelector('app-world-clock-tab [hlmEmptyContent] button, app-world-clock-tab [role="combobox"]');
    expect(clockEmptyBtn?.textContent).toContain('Add clock');

    // Clear all Meeting Planner participants -> shows empty state CTA
    comp.plannerParticipants.set([]);
    comp.onTabChange('planner');
    fixture.detectChanges();
    const plannerEmptyBtn = host.querySelector('app-meeting-planner-tab [hlmEmptyContent] button');
    expect(plannerEmptyBtn?.textContent).toContain('Load sample team');
  });
});
