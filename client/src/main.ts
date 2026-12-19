import { bootstrapApplication } from '@angular/platform-browser';
import { isToolsHubHostname, extractToolSlugFromHostname } from '@acklet/shared';

// Clear any stale static-data cache so all data is fetched live from the server
try {
  ['acklet:repos', 'acklet:tools', 'acklet:store', 'acklet:collections'].forEach(k => localStorage.removeItem(k));
} catch {
  // Ignore blocked storage in restricted browser contexts
}

const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
const pathname = typeof window !== 'undefined' ? window.location.pathname.toLowerCase().replace(/\/+$/, '') : '';
const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const queryTool = urlParams?.get('tool')?.toLowerCase();
const isQrPath = pathname === '/qr' || pathname === '/qr-generator';
const isBarcodePath = pathname === '/barcode' || pathname === '/barcode-generator';
const isDataLensPath = pathname === '/datalens' || pathname === '/data-lens' || pathname === '/json-formatter';
const isShortenerPath = pathname === '/urlshortener' || pathname === '/short';
const isTempEmailPath = pathname === '/temp-email' || pathname === '/temp-mail' || pathname === '/mail' || pathname.startsWith('/tools/temp-email') || pathname.startsWith('/tools/temp-mail');
const isFileConverterPath = pathname === '/file-converter' || pathname === '/converter' || pathname.startsWith('/tools/file-converter') || pathname.startsWith('/tools/converter') || pathname.startsWith('/convert');
const isImageConverterPath = pathname === '/image-converter' || pathname === '/img-converter' || pathname.startsWith('/tools/image-converter') || pathname.startsWith('/tools/img-converter');
const isImageCompressorPath = pathname === '/image-compressor' || pathname === '/img-compressor' || pathname === '/imagecompressor' || pathname.startsWith('/tools/image-compressor') || pathname.startsWith('/tools/img-compressor') || pathname.startsWith('/tools/imagecompressor');
const COLOR_STUDIO_MODULE_PATHS = ['/color-picker', '/image-extractor', '/gradient-generator', '/contrast-checker', '/palette-generator', '/vision-simulator', '/picker', '/extractor', '/gradient', '/contrast', '/palette', '/simulator'];
const isColorStudioPath = pathname === '/colorstudio' || pathname === '/color-studio' || pathname.startsWith('/colorstudio/') || pathname.startsWith('/color-studio/') || pathname.startsWith('/tools/colorstudio') || pathname.startsWith('/tools/color-studio') || COLOR_STUDIO_MODULE_PATHS.some((p: string) => pathname === p || pathname.startsWith(p + '/'));
const isTimezonePath = pathname === '/timezone-converter' || pathname === '/timezone' || pathname === '/tz' || pathname.startsWith('/tools/timezone-converter') || pathname.startsWith('/tools/timezone');
const DEVICE_STUDIO_MODULE_PATHS = ['/webcam', '/webcam-test', '/microphone', '/mic-test', '/microphone-test', '/speaker', '/speaker-test', '/audio-test', '/speed', '/speed-test', '/ip', '/ip-lookup', '/ip-checker', '/screen', '/screen-test', '/screenshare-test'];
const isDeviceStudioPath = pathname === '/devicestudio' || pathname === '/device-studio' || pathname.startsWith('/devicestudio/') || pathname.startsWith('/device-studio/') || pathname.startsWith('/tools/devicestudio') || pathname.startsWith('/tools/device-studio') || DEVICE_STUDIO_MODULE_PATHS.some(p => pathname === p || pathname.startsWith(p + '/'));
const isBackgroundRemoverPath = pathname === '/background-remover' || pathname.startsWith('/background-remover/') || pathname === '/remove-bg' || pathname.startsWith('/remove-bg/') || pathname.startsWith('/tools/background-remover');
const isWatermarkPath = pathname === '/watermark-remover' || pathname.startsWith('/watermark-remover/') || pathname === '/watermark' || pathname.startsWith('/watermark/') || pathname.startsWith('/tools/watermark-remover') || pathname.startsWith('/tools/watermark');
const isPdfMergePath = pathname === '/pdf-merge' || pathname === '/merge-pdf' || pathname.startsWith('/tools/pdf-merge');
const isPdfSplitPath = pathname === '/pdf-split' || pathname === '/split-pdf' || pathname.startsWith('/tools/pdf-split');
const isPdfCompressPath = pathname === '/pdf-compress' || pathname === '/compress-pdf' || pathname.startsWith('/tools/pdf-compress');
const isPassportPhotoPath = pathname === '/passport-photo' || pathname === '/passport' || pathname === '/passport-resizer' || pathname.startsWith('/tools/passport-photo') || pathname.startsWith('/tools/passport');
const isPhotoMetadataPath = pathname === '/photo-metadata' || pathname === '/metadata-remover' || pathname === '/exif-remover' || pathname.startsWith('/tools/photo-metadata') || pathname.startsWith('/tools/metadata-remover') || pathname.startsWith('/tools/exif-remover');
const isAudioTrimmerPath = pathname === '/audio-trimmer' || pathname.startsWith('/audio-trimmer/') || pathname === '/trim-audio' || pathname.startsWith('/trim-audio/') || pathname === '/tools/audio-trimmer' || pathname.startsWith('/tools/audio-trimmer/') || pathname === '/tools/trim-audio' || pathname.startsWith('/tools/trim-audio/');
const isAudioConverterPath = pathname === '/audio-converter' || pathname.startsWith('/audio-converter/') || pathname === '/tools/audio-converter' || pathname.startsWith('/tools/audio-converter/');
const validQueryTools = [
  'clipboard', 'qr', 'qr-generator', 'barcode', 'barcode-generator',
  'datalens', 'data-lens', 'json-formatter', 'urlshortener', 'short',
  'temp-email', 'temp-mail', 'tempmail', 'file-converter', 'converter',
  'image-converter', 'img-converter', 'image-compressor', 'img-compressor', 'imagecompressor',
  'colorstudio', 'color-studio', 'timezone-converter', 'timezone', 'tz',
  'devicestudio', 'device-studio', 'background-remover', 'remove-bg', 'watermark-remover', 'watermark',
  'pdf-merge', 'pdf-split', 'pdf-compress',
  'passport-photo', 'passport', 'passport-resizer',
  'photo-metadata', 'metadata-remover', 'exif-remover',
  'audio-trimmer', 'audio-converter', 'trim-audio',
];
const toolSlug = extractToolSlugFromHostname(hostname) || (queryTool && validQueryTools.includes(queryTool) ? queryTool : null);

if (isToolsHubHostname(hostname) || queryTool === 'hub' || queryTool === 'tools') {
  // Bootstrap Tools Hub (apps/tools-hub)
  import('../apps/tools-hub/src/app/app.component')
    .then(({ AppComponent }) => bootstrapApplication(AppComponent))
    .catch((err) => console.error('[ToolsHub Bootstrap Error]', err));
} else if (toolSlug === 'clipboard') {
  // Bootstrap Online Clipboard tool (apps/tool-online-clipboard)
  Promise.all([
    import('../apps/tool-online-clipboard/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Clipboard Bootstrap Error]', err));
} else if (toolSlug === 'qr' || toolSlug === 'qr-generator' || isQrPath) {
  // Bootstrap QR Generator tool (apps/tool-qr-generator)
  Promise.all([
    import('../apps/tool-qr-generator/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool QR Generator Bootstrap Error]', err));
} else if (toolSlug === 'barcode' || toolSlug === 'barcode-generator' || isBarcodePath) {
  // Bootstrap Barcode Generator tool (apps/tool-barcode-generator)
  Promise.all([
    import('../apps/tool-barcode-generator/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Barcode Generator Bootstrap Error]', err));
} else if (toolSlug === 'datalens' || toolSlug === 'data-lens' || toolSlug === 'json-formatter' || isDataLensPath) {
  // Bootstrap DataLens tool (apps/tool-datalens)
  Promise.all([
    import('../apps/tool-datalens/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool DataLens Bootstrap Error]', err));
} else if (toolSlug === 'urlshortener' || toolSlug === 'short' || isShortenerPath) {
  // Bootstrap URL Shortener tool (apps/tool-urlshortener)
  Promise.all([
    import('../apps/tool-urlshortener/src/app/app.component'),
    import('@angular/common/http'),
    import('../apps/tool-urlshortener/src/services/shortener-error.interceptor')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch, withInterceptors }, { shortenerErrorInterceptor }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch(), withInterceptors([shortenerErrorInterceptor]))]
      });
    })
    .catch((err) => console.error('[Tool URL Shortener Bootstrap Error]', err));
} else if (toolSlug === 'temp-email' || toolSlug === 'temp-mail' || toolSlug === 'tempmail' || isTempEmailPath) {
  // Bootstrap Temporary Email tool (apps/tool-temp-email)
  Promise.all([
    import('../apps/tool-temp-email/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Temp Email Bootstrap Error]', err));
} else if (toolSlug === 'file-converter' || toolSlug === 'converter' || isFileConverterPath) {
  // Bootstrap File Converter tool (apps/tool-file-converter)
  Promise.all([
    import('../apps/tool-file-converter/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool File Converter Bootstrap Error]', err));
} else if (toolSlug === 'image-converter' || toolSlug === 'img-converter' || isImageConverterPath) {
  // Bootstrap Image Converter tool (apps/tool-file-converter)
  Promise.all([
    import('../apps/tool-file-converter/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Image Converter Bootstrap Error]', err));
} else if (toolSlug === 'image-compressor' || toolSlug === 'img-compressor' || toolSlug === 'imagecompressor' || isImageCompressorPath) {
  // Dedicated Image Compressor route/host mapping
  Promise.all([
    import('../apps/tool-image-compressor/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Image Compressor Bootstrap Error]', err));
} else if (toolSlug === 'colorstudio' || toolSlug === 'color-studio' || isColorStudioPath) {
  // Bootstrap Color Studio tool (apps/tool-color-studio)
  Promise.all([
    import('../apps/tool-color-studio/src/app/app.component'),
    import('../apps/tool-color-studio/src/app/color-studio.routes'),
    import('@angular/router'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { colorStudioRoutes }, { provideRouter, withComponentInputBinding }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [
          provideHttpClient(withFetch()),
          provideRouter(colorStudioRoutes, withComponentInputBinding())
        ]
      });
    })
    .catch((err) => console.error('[Tool Color Studio Bootstrap Error]', err));
} else if (toolSlug === 'timezone-converter' || toolSlug === 'timezone' || toolSlug === 'tz' || isTimezonePath) {
  // Bootstrap Time Zone Converter tool (apps/tool-timezone-converter)
  Promise.all([
    import('../apps/tool-timezone-converter/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Time Zone Converter Bootstrap Error]', err));
} else if (toolSlug === 'devicestudio' || toolSlug === 'device-studio' || isDeviceStudioPath) {
  // Bootstrap Device Studio tool (apps/tool-device-studio)
  Promise.all([
    import('../apps/tool-device-studio/src/app/app.component'),
    import('../apps/tool-device-studio/src/app/device-studio.routes'),
    import('@angular/router'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { deviceStudioRoutes }, { provideRouter, withComponentInputBinding }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [
          provideHttpClient(withFetch()),
          provideRouter(deviceStudioRoutes, withComponentInputBinding())
        ]
      });
    })
    .catch((err) => console.error('[Tool Device Studio Bootstrap Error]', err));
} else if (toolSlug === 'background-remover' || toolSlug === 'remove-bg' || isBackgroundRemoverPath) {
  // Bootstrap Background Remover tool (apps/tool-background-remover)
  Promise.all([
    import('../apps/tool-background-remover/src/app/app.component'),
    import('../apps/tool-background-remover/src/routes'),
    import('@angular/router'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { backgroundRemoverRoutes }, { provideRouter }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [
          provideHttpClient(withFetch()),
          provideRouter(backgroundRemoverRoutes)
        ]
      });
    })
    .catch((err) => console.error('[Tool Background Remover Bootstrap Error]', err));
} else if (toolSlug === 'watermark-remover' || toolSlug === 'watermark' || isWatermarkPath) {
  // Bootstrap Watermark Remover tool (apps/tool-watermark-remover)
  Promise.all([
    import('../apps/tool-watermark-remover/src/app/app.component'),
    import('../apps/tool-watermark-remover/src/routes'),
    import('@angular/router'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { watermarkRemoverRoutes }, { provideRouter }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [
          provideHttpClient(withFetch()),
          provideRouter(watermarkRemoverRoutes)
        ]
      });
    })
    .catch((err) => console.error('[Tool Watermark Remover Bootstrap Error]', err));
} else if (
  toolSlug === 'pdf-merge' ||
  toolSlug === 'pdf-split' ||
  toolSlug === 'pdf-compress' ||
  isPdfMergePath ||
  isPdfSplitPath ||
  isPdfCompressPath
) {
  // Bootstrap dedicated PDF tool (apps/tool-pdf resolves active tool from subdomain/route/query)
  Promise.all([
    import('../apps/tool-pdf/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool PDF Bootstrap Error]', err));
} else if (toolSlug === 'passport-photo' || toolSlug === 'passport' || toolSlug === 'passport-resizer' || isPassportPhotoPath) {
  // Bootstrap Passport Photo Resizer tool (apps/tool-passport-photo)
  Promise.all([
    import('../apps/tool-passport-photo/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Passport Photo Bootstrap Error]', err));
} else if (toolSlug === 'photo-metadata' || toolSlug === 'metadata-remover' || toolSlug === 'exif-remover' || isPhotoMetadataPath) {
  // Bootstrap Photo Metadata Viewer & Remover tool (apps/tool-photo-metadata)
  Promise.all([
    import('../apps/tool-photo-metadata/src/app/app.component'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [provideHttpClient(withFetch())]
      });
    })
    .catch((err) => console.error('[Tool Photo Metadata Bootstrap Error]', err));
} else if (
  toolSlug === 'audio-converter' ||
  isAudioConverterPath
) {
  if (
    toolSlug === 'audio-converter' &&
    (pathname === '/audio-trimmer' || pathname === '/trim-audio' || pathname === '/tools/audio-trimmer') &&
    typeof window !== 'undefined'
  ) {
    window.history.replaceState(null, '', '/audio-converter');
  }
  // Bootstrap unified Audio Suite starting on Audio Converter (with Trimmer routes mounted in the same router)
  Promise.all([
    import('../apps/tool-audio-converter/src/app/app.component'),
    import('../apps/tool-audio-converter/src/routes'),
    import('@angular/router'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { audioConverterRoutes }, { provideRouter }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [
          provideHttpClient(withFetch()),
          provideRouter(audioConverterRoutes)
        ]
      });
    })
    .catch((err) => console.error('[Audio Converter Suite Bootstrap Error]', err));
} else if (
  toolSlug === 'audio-trimmer' ||
  toolSlug === 'trim-audio' ||
  isAudioTrimmerPath
) {
  if (
    (toolSlug === 'audio-trimmer' || toolSlug === 'trim-audio') &&
    (pathname === '/audio-converter' || pathname === '/tools/audio-converter') &&
    typeof window !== 'undefined'
  ) {
    window.history.replaceState(null, '', '/audio-trimmer');
  }
  // Bootstrap unified Audio Suite starting on Audio Trimmer (with Converter routes mounted in the same router)
  Promise.all([
    import('../apps/tool-audio-trimmer/src/app/app.component'),
    import('../apps/tool-audio-trimmer/src/routes'),
    import('@angular/router'),
    import('@angular/common/http')
  ])
    .then(([{ AppComponent }, { audioSuiteRoutes }, { provideRouter }, { provideHttpClient, withFetch }]) => {
      return bootstrapApplication(AppComponent, {
        providers: [
          provideHttpClient(withFetch()),
          provideRouter(audioSuiteRoutes)
        ]
      });
    })
    .catch((err) => console.error('[Audio Trimmer Suite Bootstrap Error]', err));
} else {
  // Bootstrap Acklet Portal (default)
  Promise.all([
    import('./app/app.config'),
    import('./app/app')
  ])
    .then(([{ appConfig }, { App }]) => {
      return bootstrapApplication(App, appConfig);
    })
    .catch((err) => console.error('[Portal Bootstrap Error]', err));
}

