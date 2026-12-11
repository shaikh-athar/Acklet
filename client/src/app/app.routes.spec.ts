// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter, Router } from '@angular/router';
import { routes } from './app.routes';
import { FeatureService } from './core/services/feature.service';
import { DEFAULT_FEATURE_FLAGS } from './core/config/features.config';
import { DEFAULT_WORKSPACE_TOOLS } from './core/services/workspace-state.service';
import { environment } from '../environments/environment';
import { NotFoundComponent } from './pages/not-found/not-found';
import { ToolsRedirectComponent } from './pages/tools-redirect/tools-redirect';

describe('AirVault feature flag & route gating', () => {
  beforeAll(() => {
    const testBed = getTestBed();
    if (!testBed.platform) {
      testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    }
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes)],
    });
  });

  it('defaults AIRVAULT_ENABLED (airvaultEnabled) to false', () => {
    expect(DEFAULT_FEATURE_FLAGS.airvaultEnabled).toBe(false);
    expect(environment.features.airvaultEnabled).toBe(false);
    const featureSvc = TestBed.inject(FeatureService);
    expect(featureSvc.isEnabled('airvaultEnabled')).toBe(false);
  });

  it('excludes airvault from DEFAULT_WORKSPACE_TOOLS when disabled', () => {
    expect(DEFAULT_WORKSPACE_TOOLS.some(t => t.id === 'airvault')).toBe(false);
  });

  it('routes /airvault to NotFoundComponent (404) when disabled', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/airvault');
    const active = router.routerState.snapshot.root.firstChild;
    expect(active?.component).toBe(NotFoundComponent);
  });

  it('routes /tools/app/airvault to ToolsRedirectComponent when disabled', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/tools/app/airvault');
    let leaf = router.routerState.snapshot.root;
    while (leaf.firstChild) {
      leaf = leaf.firstChild;
    }
    expect(leaf.component).toBe(ToolsRedirectComponent);
  });

  it('redirects getAirVaultUrl() to /tools when disabled', () => {
    expect(environment.getAirVaultUrl().endsWith('/tools')).toBe(true);
  });
});
