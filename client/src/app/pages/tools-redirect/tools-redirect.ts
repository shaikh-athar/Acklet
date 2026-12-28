// client/src/app/pages/tools-redirect/tools-redirect.ts
import { Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { getToolUrl, getToolsHubUrl, isToolsHubHostname, resolveToolSlugFromPath } from '@acklet/shared';

/**
 * Portal-only redirect shim.
 * Forwards portal /tools/** and legacy /<toolname> paths to the single path-based tools host
 * (https://tools.acklet.com/<toolname> or http://tools.localhost:4200/<toolname>).
 */
@Component({
  selector: 'app-tools-redirect',
  standalone: true,
  template: ``,
})
export class ToolsRedirectComponent implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (isToolsHubHostname()) return;

    const pathname = window.location.pathname || '/';
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    const slug = resolveToolSlugFromPath(pathname);

    if (slug) {
      const stripped = pathname
        .replace(/^\/tools\/[^/]+/i, '')
        .replace(/^\/[^/]+/i, '');
      const base = getToolUrl(slug);
      window.location.replace(`${base}${stripped}${search}${hash}`);
      return;
    }

    window.location.replace(getToolsHubUrl());
  }
}
