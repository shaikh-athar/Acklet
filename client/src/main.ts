import { bootstrapApplication } from '@angular/platform-browser';
import {
  isToolsHubHostname,
  resolveToolConfig,
  buildLegacySubdomainRedirectUrl,
  isUnknownToolSubdomain,
  resolveOperationRouteFromPath,
  applyOperationSeoTags,
} from '@acklet/shared';

// Clear any stale static-data cache so all data is fetched live from the server
try {
  ['acklet:repos', 'acklet:tools', 'acklet:store', 'acklet:collections'].forEach(k => localStorage.removeItem(k));
} catch {
  // Ignore blocked storage in restricted browser contexts
}

const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '');
const search = typeof window !== 'undefined' ? window.location.search : '';
const hash = typeof window !== 'undefined' ? window.location.hash : '';
const urlParams = typeof window !== 'undefined' ? new URLSearchParams(search) : null;
const queryTool = urlParams?.get('tool')?.toLowerCase() ?? null;

function bootstrapNotFound(): void {
  Promise.all([
    import('./app/app'),
    import('./app/core/interceptors/auth.interceptor'),
    import('./app/core/services/auth.service'),
    import('@angular/core'),
    import('@angular/router'),
    import('@angular/common/http'),
    import('@acklet/tool-shell'),
  ])
    .then(([{ App }, { authInterceptor }, { AuthService }, { inject, provideBrowserGlobalErrorListeners }, { provideRouter }, { provideHttpClient, withInterceptors }, { CLOUD_AUTH_TOKEN_PROVIDER, provideAckletI18n }]) =>
      bootstrapApplication(App, {
        providers: [
          provideBrowserGlobalErrorListeners(),
          provideRouter([
            { path: '**', loadComponent: () => import('./app/pages/not-found/not-found').then(m => m.NotFoundComponent), title: 'portal.routes.k404Acklet' },
          ]),
          provideHttpClient(withInterceptors([authInterceptor])),
          ...provideAckletI18n(),
          {
            provide: CLOUD_AUTH_TOKEN_PROVIDER,
            useFactory: () => {
              const auth = inject(AuthService);
              return () => auth.getAccessToken();
            },
          },
        ],
      })
    )
    .catch((err) => console.error('[404 Bootstrap Error]', err));
}

async function bootstrapWithAckletI18n(component: any, extraProviders: any[] = []): Promise<unknown> {
  const [{ provideHttpClient, withFetch }, { provideAckletI18n }] = await Promise.all([
    import('@angular/common/http'),
    import('@acklet/tool-shell'),
  ]);
  return bootstrapApplication(component, {
    providers: [provideHttpClient(withFetch()), ...provideAckletI18n(), ...extraProviders],
  });
}

function bootstrapToolBySlug(slug: string): void {
  if (slug === 'clipboard') {
    import('../apps/tool-online-clipboard/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Clipboard Bootstrap Error]', err));
  } else if (slug === 'qr-generator') {
    if (/^\/(?:tools\/)?qr(?:-generator)?\/(?:view|notes)\//i.test(normalizedPath) || normalizedPath.startsWith('/notes/')) {
      Promise.all([
        import('../apps/tool-qr-generator/src/components/landing-viewer/landing-viewer.component'),
        import('../apps/tool-qr-generator/src/components/notes-viewer/notes-viewer.component'),
        import('@angular/router'),
      ])
        .then(([{ QrLandingViewerComponent }, { QrNotesViewerComponent }, { provideRouter }]) => {
          const qrViewerRoutes = [
            { path: 'qr-generator/view/:code', component: QrLandingViewerComponent, title: 'qr-generator.routes.qrDestinationTitle' },
            { path: 'qr-generator/notes/:code', component: QrNotesViewerComponent, title: 'qr-generator.routes.sharedNoteTitle' },
            { path: 'tools/qr-generator/view/:code', component: QrLandingViewerComponent, title: 'qr-generator.routes.qrDestinationTitle' },
            { path: 'tools/qr-generator/notes/:code', component: QrNotesViewerComponent, title: 'qr-generator.routes.sharedNoteTitle' },
            { path: 'notes/:code', component: QrNotesViewerComponent, title: 'qr-generator.routes.sharedNoteTitle' },
            { path: '**', redirectTo: 'qr-generator' }
          ];
          return bootstrapWithAckletI18n(
            normalizedPath.includes('/notes/') ? QrNotesViewerComponent : QrLandingViewerComponent,
            [provideRouter(qrViewerRoutes)]
          );
        })
        .catch((err) => console.error('[Tool QR Viewer Bootstrap Error]', err));
      return;
    }

    import('../apps/tool-qr-generator/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool QR Generator Bootstrap Error]', err));
  } else if (slug === 'barcode-generator') {
    import('../apps/tool-barcode-generator/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Barcode Generator Bootstrap Error]', err));
  } else if (slug === 'datalens') {
    import('../apps/tool-datalens/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool DataLens Bootstrap Error]', err));
  } else if (slug === 'url-shortener') {
    Promise.all([
      import('../apps/tool-urlshortener/src/app/app.component'),
      import('@angular/common/http'),
      import('../apps/tool-urlshortener/src/services/shortener-error.interceptor')
    ])
      .then(([{ AppComponent }, { withInterceptors }, { shortenerErrorInterceptor }]) =>
        bootstrapWithAckletI18n(AppComponent, [withInterceptors([shortenerErrorInterceptor])])
      )
      .catch((err) => console.error('[Tool URL Shortener Bootstrap Error]', err));
  } else if (slug === 'temp-email') {
    import('../apps/tool-temp-email/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Temp Email Bootstrap Error]', err));
  } else if (slug === 'file-converter' || slug === 'image-converter') {
    import('../apps/tool-file-converter/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool File/Image Converter Bootstrap Error]', err));
  } else if (slug === 'image-compressor') {
    import('../apps/tool-image-compressor/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Image Compressor Bootstrap Error]', err));
  } else if (slug === 'color-studio') {
    Promise.all([
      import('../apps/tool-color-studio/src/app/app.component'),
      import('../apps/tool-color-studio/src/app/color-studio.routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { colorStudioRoutes }, { provideRouter, withComponentInputBinding }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(colorStudioRoutes, withComponentInputBinding())])
      )
      .catch((err) => console.error('[Tool Color Studio Bootstrap Error]', err));
  } else if (slug === 'timezone-converter') {
    import('../apps/tool-timezone-converter/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Time Zone Converter Bootstrap Error]', err));
  } else if (slug === 'device-studio') {
    Promise.all([
      import('../apps/tool-device-studio/src/app/app.component'),
      import('../apps/tool-device-studio/src/app/device-studio.routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { deviceStudioRoutes }, { provideRouter, withComponentInputBinding }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(deviceStudioRoutes, withComponentInputBinding())])
      )
      .catch((err) => console.error('[Tool Device Studio Bootstrap Error]', err));
  } else if (slug === 'background-remover') {
    Promise.all([
      import('../apps/tool-background-remover/src/app/app.component'),
      import('../apps/tool-background-remover/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { backgroundRemoverRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(backgroundRemoverRoutes)])
      )
      .catch((err) => console.error('[Tool Background Remover Bootstrap Error]', err));
  } else if (slug === 'watermark-remover') {
    Promise.all([
      import('../apps/tool-watermark-remover/src/app/app.component'),
      import('../apps/tool-watermark-remover/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { watermarkRemoverRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(watermarkRemoverRoutes)])
      )
      .catch((err) => console.error('[Tool Watermark Remover Bootstrap Error]', err));
  } else if (slug === 'pdf-merge' || slug === 'pdf-split' || slug === 'pdf-compress' || slug === 'pdf-organize' || slug === 'pdf-crop') {
    import('../apps/tool-pdf/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool PDF Bootstrap Error]', err));
  } else if (slug === 'passport-photo') {
    import('../apps/tool-passport-photo/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Passport Photo Bootstrap Error]', err));
  } else if (slug === 'photo-metadata') {
    import('../apps/tool-photo-metadata/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[Tool Photo Metadata Bootstrap Error]', err));
  } else if (slug === 'audio-converter') {
    Promise.all([
      import('../apps/tool-audio-converter/src/app/app.component'),
      import('../apps/tool-audio-converter/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { audioConverterRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(audioConverterRoutes)])
      )
      .catch((err) => console.error('[Audio Converter Suite Bootstrap Error]', err));
  } else if (slug === 'audio-trimmer') {
    Promise.all([
      import('../apps/tool-audio-trimmer/src/app/app.component'),
      import('../apps/tool-audio-trimmer/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { audioSuiteRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(audioSuiteRoutes)])
      )
      .catch((err) => console.error('[Audio Trimmer Suite Bootstrap Error]', err));
  } else if (slug === 'translate-files') {
    Promise.all([
      import('../apps/tool-translate-files/src/app/app.component'),
      import('../apps/tool-translate-files/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { translateFilesRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(translateFilesRoutes)])
      )
      .catch((err) => console.error('[Translate Files Bootstrap Error]', err));
  } else if (slug === 'compiler') {
    Promise.all([
      import('../apps/tool-compiler/src/app/app.component'),
      import('../apps/tool-compiler/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { compilerRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(compilerRoutes)])
      )
      .catch((err) => console.error('[Tool Compiler Bootstrap Error]', err));
  } else if (slug === 'resume-builder') {
    Promise.all([
      import('../apps/tool-resume-builder/src/app/app.component'),
      import('../apps/tool-resume-builder/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { resumeBuilderRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(resumeBuilderRoutes)])
      )
      .catch((err) => console.error('[Resume Builder Bootstrap Error]', err));
  } else if (slug === 'resume-checker') {
    Promise.all([
      import('../apps/tool-resume-checker/src/app/app.component'),
      import('../apps/tool-resume-checker/src/routes'),
      import('@angular/router'),
    ])
      .then(([{ AppComponent }, { resumeCheckerRoutes }, { provideRouter }]) =>
        bootstrapWithAckletI18n(AppComponent, [provideRouter(resumeCheckerRoutes)])
      )
      .catch((err) => console.error('[Resume ATS Checker Bootstrap Error]', err));
  } else {
    bootstrapNotFound();
  }
}

// 1. Legacy subdomain fallback redirect (when proxy/edge 301 is bypassed in local dev)
const legacyRedirect = typeof window !== 'undefined'
  ? buildLegacySubdomainRedirectUrl(hostname, pathname, search, hash)
  : null;

if (legacyRedirect && typeof window !== 'undefined') {
  window.location.replace(legacyRedirect);
} else if (typeof window !== 'undefined' && isUnknownToolSubdomain(hostname)) {
  // 2. Unknown subdomains render 404 (never redirect to home)
  bootstrapNotFound();
} else if (isToolsHubHostname(hostname)) {
  // 3. Single path-based Tools Host (tools.acklet.com / tools.localhost:4200)
  const routeResolution = resolveOperationRouteFromPath(pathname);

  if (routeResolution.kind === 'hub' && queryTool && resolveToolConfig(queryTool)) {
    bootstrapToolBySlug(resolveToolConfig(queryTool)!.slug);
  } else if (routeResolution.kind === 'hub') {
    import('../apps/tools-hub/src/app/app.component')
      .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
      .catch((err) => console.error('[ToolsHub Bootstrap Error]', err));
  } else if (routeResolution.kind === 'redirect-to-tool') {
    // Unknown operation slug under a valid tool -> redirect cleanly to the tool's base page
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `${routeResolution.redirectPath}${search}${hash}`);
    }
    bootstrapToolBySlug(routeResolution.toolSlug);
  } else if (routeResolution.kind === 'operation') {
    const canonicalPath = `/${routeResolution.toolSlug}/${routeResolution.operation.operationSlug}`;
    if (normalizedPath !== canonicalPath && typeof window !== 'undefined') {
      window.history.replaceState(null, '', `${canonicalPath}${search}${hash}`);
    }
    applyOperationSeoTags(routeResolution.operation);
    bootstrapToolBySlug(routeResolution.toolSlug);
  } else if (routeResolution.kind === 'tool') {
    const resolvedSlug = routeResolution.toolSlug;
    // Normalize legacy unhyphenated or /tools/ prefix on the tools host to canonical /<slug>
    const firstSeg = normalizedPath.replace(/^\/+/, '').split('/')[0];
    if (firstSeg && firstSeg !== resolvedSlug && firstSeg !== 'notes' && firstSeg !== 'c' && typeof window !== 'undefined') {
      const remainder = firstSeg === 'tools'
        ? normalizedPath.replace(/^\/tools\/[^/]+/i, '')
        : normalizedPath.replace(new RegExp(`^/${firstSeg}`, 'i'), '');
      const canonical = `/${resolvedSlug}${remainder}${search}${hash}`;
      window.history.replaceState(null, '', canonical);
    }
    bootstrapToolBySlug(resolvedSlug);
  } else {
    bootstrapNotFound();
  }
} else if (queryTool === 'hub' || queryTool === 'tools') {
  import('../apps/tools-hub/src/app/app.component')
    .then(({ AppComponent }) => bootstrapWithAckletI18n(AppComponent))
    .catch((err) => console.error('[ToolsHub Bootstrap Error]', err));
} else if (queryTool && resolveToolConfig(queryTool)) {
  const slug = resolveToolConfig(queryTool)!.slug;
  bootstrapToolBySlug(slug);
} else {
  // 4. Acklet Portal (acklet.com / localhost:4200)
  Promise.all([
    import('./app/app.config'),
    import('./app/app')
  ])
    .then(([{ appConfig }, { App }]) => bootstrapApplication(App, appConfig))
    .catch((err) => console.error('[Portal Bootstrap Error]', err));
}
