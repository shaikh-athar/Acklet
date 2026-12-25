import { bootstrapApplication } from '@angular/platform-browser';
import {
  isToolsHubHostname,
  resolveToolConfig,
  buildLegacySubdomainRedirectUrl,
  isUnknownToolSubdomain,
} from '@acklet/shared';

// Clear any stale static-data cache so all data is fetched live from the server
try {
  ['acklet:repos', 'acklet:tools', 'acklet:store', 'acklet:collections'].forEach((k) =>
    localStorage.removeItem(k)
  );
} catch {
  // Ignore blocked storage in restricted browser contexts
}

const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const search = typeof window !== 'undefined' ? window.location.search : '';
const hash = typeof window !== 'undefined' ? window.location.hash : '';
const urlParams = typeof window !== 'undefined' ? new URLSearchParams(search) : null;
const queryTool = urlParams?.get('tool')?.toLowerCase() ?? null;

function bootstrapNotFound(): void {
  import('./app/pages/not-found/not-found')
    .then(({ NotFoundComponent }) => bootstrapApplication(NotFoundComponent))
    .catch((err) => console.error('[404 Bootstrap Error]', err));
}

async function bootstrapToolsSpaHost(): Promise<void> {
  const [
    { provideHttpClient, withFetch, withInterceptors },
    { provideRouter, withComponentInputBinding, withDisabledInitialNavigation, withRouterConfig },
    { provideAckletI18n },
    { ToolsSpaHostComponent },
    { shortenerErrorInterceptor },
  ] = await Promise.all([
    import('@angular/common/http'),
    import('@angular/router'),
    import('@acklet/tool-shell'),
    import('./app/tools-spa-host.component'),
    import('../apps/tool-urlshortener/src/services/shortener-error.interceptor'),
  ]);

  const scopedShortenerInterceptor = (req: any, next: any) =>
    req?.url?.includes('/api/v1/short') || req?.url?.includes('/shorten')
      ? shortenerErrorInterceptor(req, next)
      : next(req);

  await bootstrapApplication(ToolsSpaHostComponent, {
    providers: [
      provideHttpClient(withFetch(), withInterceptors([scopedShortenerInterceptor])),
      provideRouter(
        [],
        withComponentInputBinding(),
        withDisabledInitialNavigation(),
        withRouterConfig({ onSameUrlNavigation: 'reload' })
      ),
      ...provideAckletI18n(),
    ],
  });
}

// 1. Legacy subdomain fallback redirect (when proxy/edge 301 is bypassed in local dev)
const legacyRedirect =
  typeof window !== 'undefined'
    ? buildLegacySubdomainRedirectUrl(hostname, pathname, search, hash)
    : null;

if (legacyRedirect && typeof window !== 'undefined') {
  window.location.replace(legacyRedirect);
} else if (typeof window !== 'undefined' && isUnknownToolSubdomain(hostname)) {
  // 2. Unknown subdomains render 404 (never redirect to home)
  bootstrapNotFound();
} else if (
  isToolsHubHostname(hostname) ||
  queryTool === 'hub' ||
  queryTool === 'tools' ||
  (queryTool && resolveToolConfig(queryTool))
) {
  // 3. Persistent single-runtime SPA Tools Host (in-memory handoff & session state)
  bootstrapToolsSpaHost().catch((err) =>
    console.error('[Tools SPA Host Bootstrap Error]', err)
  );
} else {
  // 4. Acklet Portal (acklet.com / localhost:4200)
  Promise.all([import('./app/app.config'), import('./app/app')])
    .then(([{ appConfig }, { App }]) => bootstrapApplication(App, appConfig))
    .catch((err) => console.error('[Portal Bootstrap Error]', err));
}
