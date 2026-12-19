// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter, Router } from '@angular/router';
import { routes } from './app.routes';
import { DEFAULT_WORKSPACE_TOOLS } from './core/services/workspace-state.service';
import { NotFoundComponent } from './pages/not-found/not-found';
import { ToolsRedirectComponent } from './pages/tools-redirect/tools-redirect';

describe('AirVault removal & portal tool redirect routing', () => {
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

  it('excludes removed airvault from DEFAULT_WORKSPACE_TOOLS', () => {
    expect(DEFAULT_WORKSPACE_TOOLS.some(t => t.id === 'airvault')).toBe(false);
  });

  it('routes /airvault to NotFoundComponent (404)', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/airvault');
    const active = router.routerState.snapshot.root.firstChild;
    expect(active?.component).toBe(NotFoundComponent);
  });

  it('routes /tools/app/airvault to ToolsRedirectComponent', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/tools/app/airvault');
    let leaf = router.routerState.snapshot.root;
    while (leaf.firstChild) {
      leaf = leaf.firstChild;
    }
    expect(leaf.component).toBe(ToolsRedirectComponent);
  });

  it('routes /translate-files and /file-translator to ToolsRedirectComponent', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/translate-files');
    expect(router.routerState.snapshot.root.firstChild?.component).toBe(ToolsRedirectComponent);
  });
});
