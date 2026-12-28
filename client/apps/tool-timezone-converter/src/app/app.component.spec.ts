// apps/tool-timezone-converter/src/app/app.component.spec.ts
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { AppComponent } from './app.component';

describe('ToolTimezoneConverter AppComponent', () => {
  it('loads the timezone-converter manifest from registry', () => {
    const comp = new AppComponent();
    expect(comp.manifest).toBeDefined();
    expect(comp.manifest.id).toBe('timezone-converter');
    expect(comp.manifest.slug).toBe('timezone-converter');
    expect(comp.manifest.name).toBe('Time Zone Converter');
    expect(comp.manifest.accent).toBe('blue');
  });

  it('uses fullBleed layout configuration', () => {
    const comp = new AppComponent();
    expect(comp.shellConfig.layout).toBe('fullBleed');
    expect(comp.shellConfig.showDescriptionCard).toBe(false);
  });
});
