// @vitest-environment jsdom
// apps/tools-hub/src/app/app.component.spec.ts
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { HubHomeComponent } from '@acklet/tool-shell';

describe('ToolsHub HubHomeComponent', () => {
  function createHub(): HubHomeComponent {
    const rootInjector = {
      get: (_token: any, notFound?: any) => notFound
    } as any;
    const envInjector = createEnvironmentInjector([], rootInjector);
    return runInInjectionContext(envInjector, () => new HubHomeComponent());
  }

  it('should initialize and load live tools from registry', () => {
    const hub = createHub();
    expect(hub).toBeTruthy();

    const liveTools = hub.liveTools();
    expect(liveTools.length).toBeGreaterThan(0);
    expect(liveTools.some(t => t.slug === 'clipboard')).toBe(true);

    const categoryGroups = hub.categoryGroups();
    expect(categoryGroups.length).toBeGreaterThan(0);
    expect(categoryGroups.some(g => g.category === 'Utilities')).toBe(true);
  });

  it('should filter tools by search query', () => {
    const hub = createHub();
    hub.onSearchChange('clipboard');
    expect(hub.filteredTools().length).toBe(1);
    expect(hub.filteredTools()[0].slug).toBe('clipboard');

    hub.onSearchChange('nonexistent-query-xyz');
    expect(hub.filteredTools().length).toBe(0);
  });

  it('should manage category selection and clear filters', () => {
    const hub = createHub();
    hub.selectCategory('Utilities');
    expect(hub.selectedCategory()).toBe('utilities');

    hub.clearAllFilters();
    expect(hub.selectedCategory()).toBe('ALL');
    expect(hub.searchQuery()).toBe('');
  });

  it('keeps All individual-only with separated studio tools and groups Studios tab with both studios + sub-tools', () => {
    const hub = createHub();
    const allSlugs = hub.allLiveTools().map(t => t.slug);
    expect(allSlugs.length).toBe(36);
    expect(allSlugs).toContain('resume-builder');
    expect(allSlugs).toContain('resume-checker');
    expect(allSlugs).not.toContain('color-studio');
    expect(allSlugs).not.toContain('device-studio');
    expect(allSlugs).toContain('color-studio/color-picker');
    expect(allSlugs).toContain('device-studio/webcam');
    expect(hub.allLiveTools().every(t => !t.subItems || t.subItems.length === 0)).toBe(true);

    expect(hub.tabsList().some(tab => tab.id === 'studios' && tab.label === 'Studios')).toBe(true);

    hub.selectTab('design');
    expect(hub.displayedTools().length).toBe(8);

    hub.selectTab('diagnostics');
    expect(hub.displayedTools().length).toBe(6);

    hub.selectTab('studios');
    const studioSlugs = hub.displayedTools().map(t => t.slug);
    expect(studioSlugs).toEqual(['color-studio', 'device-studio']);
    expect(hub.displayedTools().every(t => !t.subItems || t.subItems.length === 0)).toBe(true);

    for (const t of hub.allLiveTools()) {
      expect(hub.getToolShortDescription(t).length).toBeLessThanOrEqual(80);
    }
  });
});
