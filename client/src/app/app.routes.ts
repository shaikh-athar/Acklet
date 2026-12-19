// src/app/app.routes.ts
import { Routes } from '@angular/router';
import { authGuard, publisherGuard, adminGuard } from './core/auth/auth.guard';
import { ToolsRedirectComponent } from './pages/tools-redirect/tools-redirect';

export const routes: Routes = [
  // --- Standalone Tool Applications (Pure Tool UI with ts-shell, No Platform Shell) ---
  {
    path: 'qr',
    loadComponent: () => import('../../apps/tool-qr-generator/src/app/app.component').then(m => m.AppComponent),
    title: 'QR Code Generator — Acklet'
  },
  { path: 'qr-generator', redirectTo: 'qr', pathMatch: 'full' },
  {
    path: 'barcode',
    loadComponent: () => import('../../apps/tool-barcode-generator/src/app/app.component').then(m => m.AppComponent),
    title: 'Barcode Generator — Acklet'
  },
  {
    path: 'barcode/:slug',
    loadComponent: () => import('../../apps/tool-barcode-generator/src/app/app.component').then(m => m.AppComponent),
    title: 'Barcode Generator — Acklet'
  },
  { path: 'barcode-generator', redirectTo: 'barcode', pathMatch: 'full' },
  {
    path: 'tools/barcode-generator',
    loadComponent: () => import('../../apps/tool-barcode-generator/src/app/app.component').then(m => m.AppComponent),
    title: 'Barcode Generator — Acklet'
  },
  {
    path: 'tools/barcode-generator/:slug',
    loadComponent: () => import('../../apps/tool-barcode-generator/src/app/app.component').then(m => m.AppComponent),
    title: 'Barcode Generator — Acklet'
  },
  { path: 'tools/barcode', redirectTo: 'tools/barcode-generator', pathMatch: 'full' },
  {
    path: 'tools/qr-generator',
    loadComponent: () => import('../../apps/tool-qr-generator/src/app/app.component').then(m => m.AppComponent),
    title: 'QR Code Generator — Acklet'
  },
  {
    path: 'tools/qr-generator/view/:code',
    loadComponent: () => import('../../apps/tool-qr-generator/src/components/landing-viewer/landing-viewer.component').then(m => m.QrLandingViewerComponent),
    title: 'QR Destination — Acklet'
  },
  {
    path: 'tools/qr-generator/notes/:code',
    loadComponent: () => import('../../apps/tool-qr-generator/src/components/notes-viewer/notes-viewer.component').then(m => m.QrNotesViewerComponent),
    title: 'Shared Note — Acklet'
  },
  {
    path: 'notes/:code',
    loadComponent: () => import('../../apps/tool-qr-generator/src/components/notes-viewer/notes-viewer.component').then(m => m.QrNotesViewerComponent),
    title: 'Shared Note — Acklet'
  },
  { path: 'tools/qr', redirectTo: 'tools/qr-generator', pathMatch: 'full' },
  {
    path: 'tools/clipboard',
    loadComponent: () => import('../../apps/tool-online-clipboard/src/app/app.component').then(m => m.AppComponent),
    title: 'Online Clipboard — Acklet'
  },
  { path: 'tools/online-clipboard', redirectTo: 'tools/clipboard', pathMatch: 'full' },
  { path: 'tools/app/airvault', redirectTo: 'tools/clipboard', pathMatch: 'full' },
  {
    path: 'datalens',
    loadComponent: () => import('../../apps/tool-datalens/src/app/app.component').then(m => m.AppComponent),
    title: 'DataLens (JSON Formatter) — Acklet'
  },
  { path: 'data-lens', redirectTo: 'datalens', pathMatch: 'full' },
  { path: 'json-formatter', redirectTo: 'datalens', pathMatch: 'full' },
  {
    path: 'tools/datalens',
    loadComponent: () => import('../../apps/tool-datalens/src/app/app.component').then(m => m.AppComponent),
    title: 'DataLens (JSON Formatter) — Acklet'
  },
  { path: 'tools/data-lens', redirectTo: 'tools/datalens', pathMatch: 'full' },
  { path: 'tools/app/datalens', redirectTo: 'tools/datalens', pathMatch: 'full' },
  {
    path: 'temp-email',
    loadComponent: () => import('../../apps/tool-temp-email/src/app/app.component').then(m => m.AppComponent),
    title: 'Temporary Email Generator & Inbox — Acklet'
  },
  { path: 'temp-mail', redirectTo: 'temp-email', pathMatch: 'full' },
  { path: 'mail', redirectTo: 'temp-email', pathMatch: 'full' },
  {
    path: 'tools/temp-email',
    loadComponent: () => import('../../apps/tool-temp-email/src/app/app.component').then(m => m.AppComponent),
    title: 'Temporary Email Generator & Inbox — Acklet'
  },
  { path: 'tools/temp-mail', redirectTo: 'tools/temp-email', pathMatch: 'full' },
  { path: 'tools/mail', redirectTo: 'tools/temp-email', pathMatch: 'full' },
  {
    path: 'tools/file-converter',
    loadComponent: () => import('../../apps/tool-file-converter/src/app/app.component').then(m => m.AppComponent),
    title: 'File Converter | Acklet'
  },
  {
    path: 'convert/:pair',
    loadComponent: () => import('../../apps/tool-file-converter/src/app/app.component').then(m => m.AppComponent),
    title: 'File Converter | Acklet'
  },
  { path: 'file-converter', redirectTo: 'tools/file-converter', pathMatch: 'full' },
  { path: 'converter', redirectTo: 'tools/file-converter', pathMatch: 'full' },
  { path: 'tools/converter', redirectTo: 'tools/file-converter', pathMatch: 'full' },
  {
    path: 'tools/image-converter',
    loadComponent: () => import('../../apps/tool-file-converter/src/app/app.component').then(m => m.AppComponent),
    title: 'Image Converter | Acklet'
  },
  { path: 'image-converter', redirectTo: 'tools/image-converter', pathMatch: 'full' },
  { path: 'img-converter', redirectTo: 'tools/image-converter', pathMatch: 'full' },
  { path: 'tools/img-converter', redirectTo: 'tools/image-converter', pathMatch: 'full' },
  {
    path: 'tools/image-compressor',
    loadComponent: () => import('../../apps/tool-image-compressor/src/app/app.component').then(m => m.AppComponent),
    title: 'Image Compressor | Acklet'
  },
  { path: 'image-compressor', redirectTo: 'tools/image-compressor', pathMatch: 'full' },
  { path: 'img-compressor', redirectTo: 'tools/image-compressor', pathMatch: 'full' },
  { path: 'imagecompressor', redirectTo: 'tools/image-compressor', pathMatch: 'full' },
  { path: 'tools/img-compressor', redirectTo: 'tools/image-compressor', pathMatch: 'full' },
  { path: 'tools/imagecompressor', redirectTo: 'tools/image-compressor', pathMatch: 'full' },
  {
    path: 'colorstudio',
    loadComponent: () => import('../../apps/tool-color-studio/src/app/app.component').then(m => m.AppComponent),
    title: 'Color Studio — Professional Color Tools | Acklet',
    children: [
      { path: '', loadComponent: () => import('../../apps/tool-color-studio/src/components/landing/color-studio-landing.component').then(m => m.ColorStudioLandingComponent) },
      { path: ':module', loadComponent: () => import('../../apps/tool-color-studio/src/app/app.component').then(m => m.AppComponent) }
    ]
  },
  { path: 'color-studio', redirectTo: 'colorstudio', pathMatch: 'full' },
  { path: 'color-picker', redirectTo: 'colorstudio/color-picker', pathMatch: 'full' },
  { path: 'image-extractor', redirectTo: 'colorstudio/image-extractor', pathMatch: 'full' },
  { path: 'gradient-generator', redirectTo: 'colorstudio/gradient-generator', pathMatch: 'full' },
  { path: 'contrast-checker', redirectTo: 'colorstudio/contrast-checker', pathMatch: 'full' },
  { path: 'palette-generator', redirectTo: 'colorstudio/palette-generator', pathMatch: 'full' },
  { path: 'vision-simulator', redirectTo: 'colorstudio/vision-simulator', pathMatch: 'full' },
  {
    path: 'tools/colorstudio',
    loadComponent: () => import('../../apps/tool-color-studio/src/app/app.component').then(m => m.AppComponent),
    title: 'Color Studio — Professional Color Tools | Acklet',
    children: [
      { path: '', loadComponent: () => import('../../apps/tool-color-studio/src/components/landing/color-studio-landing.component').then(m => m.ColorStudioLandingComponent) },
      { path: ':module', loadComponent: () => import('../../apps/tool-color-studio/src/app/app.component').then(m => m.AppComponent) }
    ]
  },
  { path: 'tools/color-studio', redirectTo: 'tools/colorstudio', pathMatch: 'full' },
  {
    path: 'timezone-converter',
    loadComponent: () => import('../../apps/tool-timezone-converter/src/app/app.component').then(m => m.AppComponent),
    title: 'Time Zone Converter — Acklet'
  },
  { path: 'timezone', redirectTo: 'timezone-converter', pathMatch: 'full' },
  {
    path: 'tools/timezone-converter',
    loadComponent: () => import('../../apps/tool-timezone-converter/src/app/app.component').then(m => m.AppComponent),
    title: 'Time Zone Converter — Acklet'
  },
  { path: 'tools/timezone', redirectTo: 'tools/timezone-converter', pathMatch: 'full' },
  {
    path: 'devicestudio',
    loadComponent: () => import('../../apps/tool-device-studio/src/app/app.component').then(m => m.AppComponent),
    title: 'Device Studio — Hardware & Network Diagnostics | Acklet',
    children: [
      { path: '', loadComponent: () => import('../../apps/tool-device-studio/src/components/landing/device-studio-landing.component').then(m => m.DeviceStudioLandingComponent) },
      { path: ':module', loadComponent: () => import('../../apps/tool-device-studio/src/app/app.component').then(m => m.AppComponent) }
    ]
  },
  { path: 'device-studio', redirectTo: 'devicestudio', pathMatch: 'full' },
  { path: 'webcam-test', redirectTo: 'devicestudio/webcam', pathMatch: 'full' },
  { path: 'webcam', redirectTo: 'devicestudio/webcam', pathMatch: 'full' },
  { path: 'mic-test', redirectTo: 'devicestudio/microphone', pathMatch: 'full' },
  { path: 'microphone-test', redirectTo: 'devicestudio/microphone', pathMatch: 'full' },
  { path: 'speaker-test', redirectTo: 'devicestudio/speaker', pathMatch: 'full' },
  { path: 'audio-test', redirectTo: 'devicestudio/speaker', pathMatch: 'full' },
  { path: 'speed-test', redirectTo: 'devicestudio/speed', pathMatch: 'full' },
  { path: 'ip-checker', redirectTo: 'devicestudio/ip', pathMatch: 'full' },
  { path: 'ip-lookup', redirectTo: 'devicestudio/ip', pathMatch: 'full' },
  { path: 'screen-test', redirectTo: 'devicestudio/screen', pathMatch: 'full' },
  { path: 'screenshare-test', redirectTo: 'devicestudio/screen', pathMatch: 'full' },
  {
    path: 'tools/devicestudio',
    loadComponent: () => import('../../apps/tool-device-studio/src/app/app.component').then(m => m.AppComponent),
    title: 'Device Studio — Hardware & Network Diagnostics | Acklet',
    children: [
      { path: '', loadComponent: () => import('../../apps/tool-device-studio/src/components/landing/device-studio-landing.component').then(m => m.DeviceStudioLandingComponent) },
      { path: ':module', loadComponent: () => import('../../apps/tool-device-studio/src/app/app.component').then(m => m.AppComponent) }
    ]
  },
  { path: 'tools/device-studio', redirectTo: 'tools/devicestudio', pathMatch: 'full' },
  {
    path: 'background-remover',
    loadComponent: () => import('../../apps/tool-background-remover/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-background-remover/src/routes').then(m => m.BACKGROUND_REMOVER_SCREEN_ROUTES),
    title: 'Background Remover — Acklet'
  },
  { path: 'remove-bg', redirectTo: 'background-remover', pathMatch: 'prefix' },
  {
    path: 'tools/background-remover',
    loadComponent: () => import('../../apps/tool-background-remover/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-background-remover/src/routes').then(m => m.BACKGROUND_REMOVER_SCREEN_ROUTES),
    title: 'Background Remover — Acklet'
  },
  {
    path: 'watermark-remover',
    loadComponent: () => import('../../apps/tool-watermark-remover/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-watermark-remover/src/routes').then(m => m.WATERMARK_REMOVER_SCREEN_ROUTES),
    title: 'Watermark Remover — AI Image Cleaner | Acklet'
  },
  { path: 'watermark', redirectTo: 'watermark-remover', pathMatch: 'prefix' },
  {
    path: 'tools/watermark-remover',
    loadComponent: () => import('../../apps/tool-watermark-remover/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-watermark-remover/src/routes').then(m => m.WATERMARK_REMOVER_SCREEN_ROUTES),
    title: 'Watermark Remover — AI Image Cleaner | Acklet'
  },
  { path: 'tools/watermark', redirectTo: 'tools/watermark-remover', pathMatch: 'prefix' },
  {
    path: 'pdf-merge',
    loadComponent: () => import('../../apps/tool-pdf/src/app/app.component').then(m => m.AppComponent),
    title: 'PDF Merge — Combine PDFs in Order | Acklet'
  },
  {
    path: 'tools/pdf-merge',
    loadComponent: () => import('../../apps/tool-pdf/src/app/app.component').then(m => m.AppComponent),
    title: 'PDF Merge — Combine PDFs in Order | Acklet'
  },
  { path: 'merge-pdf', redirectTo: 'pdf-merge', pathMatch: 'full' },
  {
    path: 'pdf-split',
    loadComponent: () => import('../../apps/tool-pdf/src/app/app.component').then(m => m.AppComponent),
    title: 'PDF Split — Extract & Split PDF Pages | Acklet'
  },
  {
    path: 'tools/pdf-split',
    loadComponent: () => import('../../apps/tool-pdf/src/app/app.component').then(m => m.AppComponent),
    title: 'PDF Split — Extract & Split PDF Pages | Acklet'
  },
  { path: 'split-pdf', redirectTo: 'pdf-split', pathMatch: 'full' },
  {
    path: 'pdf-compress',
    loadComponent: () => import('../../apps/tool-pdf/src/app/app.component').then(m => m.AppComponent),
    title: 'PDF Compress — Make PDFs Smaller | Acklet'
  },
  {
    path: 'tools/pdf-compress',
    loadComponent: () => import('../../apps/tool-pdf/src/app/app.component').then(m => m.AppComponent),
    title: 'PDF Compress — Make PDFs Smaller | Acklet'
  },
  { path: 'compress-pdf', redirectTo: 'pdf-compress', pathMatch: 'full' },
  {
    path: 'passport-photo',
    loadComponent: () => import('../../apps/tool-passport-photo/src/app/app.component').then(m => m.AppComponent),
    title: 'Passport & ID Photo Resizer — Acklet'
  },
  { path: 'passport', redirectTo: 'passport-photo', pathMatch: 'full' },
  { path: 'passport-resizer', redirectTo: 'passport-photo', pathMatch: 'full' },
  {
    path: 'tools/passport-photo',
    loadComponent: () => import('../../apps/tool-passport-photo/src/app/app.component').then(m => m.AppComponent),
    title: 'Passport & ID Photo Resizer — Acklet'
  },
  { path: 'tools/passport', redirectTo: 'tools/passport-photo', pathMatch: 'full' },
  { path: 'tools/passport-resizer', redirectTo: 'tools/passport-photo', pathMatch: 'full' },
  {
    path: 'photo-metadata',
    loadComponent: () => import('../../apps/tool-photo-metadata/src/app/app.component').then(m => m.AppComponent),
    title: 'Photo Metadata Viewer & Remover — Acklet'
  },
  { path: 'metadata-remover', redirectTo: 'photo-metadata', pathMatch: 'full' },
  { path: 'exif-remover', redirectTo: 'photo-metadata', pathMatch: 'full' },
  {
    path: 'tools/photo-metadata',
    loadComponent: () => import('../../apps/tool-photo-metadata/src/app/app.component').then(m => m.AppComponent),
    title: 'Photo Metadata Viewer & Remover — Acklet'
  },
  { path: 'tools/metadata-remover', redirectTo: 'tools/photo-metadata', pathMatch: 'full' },
  { path: 'tools/exif-remover', redirectTo: 'tools/photo-metadata', pathMatch: 'full' },
  {
    path: 'audio-trimmer',
    loadComponent: () => import('../../apps/tool-audio-trimmer/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-audio-trimmer/src/routes').then(m => m.AUDIO_TRIMMER_SCREEN_ROUTES),
    title: 'Audio Trimmer — Acklet'
  },
  { path: 'trim-audio', redirectTo: 'audio-trimmer', pathMatch: 'full' },
  {
    path: 'tools/audio-trimmer',
    loadComponent: () => import('../../apps/tool-audio-trimmer/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-audio-trimmer/src/routes').then(m => m.AUDIO_TRIMMER_SCREEN_ROUTES),
    title: 'Audio Trimmer — Acklet'
  },
  { path: 'tools/trim-audio', redirectTo: 'tools/audio-trimmer', pathMatch: 'full' },
  {
    path: 'audio-converter',
    loadComponent: () => import('../../apps/tool-audio-converter/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-audio-converter/src/routes').then(m => m.AUDIO_CONVERTER_SCREEN_ROUTES),
    title: 'Audio Converter — Acklet'
  },
  {
    path: 'tools/audio-converter',
    loadComponent: () => import('../../apps/tool-audio-converter/src/app/app.component').then(m => m.AppComponent),
    loadChildren: () => import('../../apps/tool-audio-converter/src/routes').then(m => m.AUDIO_CONVERTER_SCREEN_ROUTES),
    title: 'Audio Converter — Acklet'
  },

  // --- Public Pages under main header/navbar layout ---
  {
    path: '',
    loadComponent: () => import('./layout/main-layout/main-layout').then(m => m.MainLayoutComponent),
    children: [
      { path: '', loadComponent: () => import('./pages/home/home').then(m => m.HomeComponent), title: 'Acklet — Solve digital problems, instantly' },
      
      // Tools → redirect every /tools/** path to the Tools Hub subdomain
      {
        path: 'tools',
        children: [
          { path: '**', component: ToolsRedirectComponent },
        ]
      },

      // /categories also goes to Tools Hub
      { path: 'categories', component: ToolsRedirectComponent },
      { path: 'about', loadComponent: () => import('./pages/about/about').then(m => m.AboutComponent), title: 'About — Acklet' },
      { path: 'contact', loadComponent: () => import('./pages/contact/contact').then(m => m.ContactComponent), title: 'Contact — Acklet' },
      
      // Community
      { path: 'community/discussions', loadComponent: () => import('./pages/community/discussions/discussions').then(m => m.CommunityDiscussionsComponent), title: 'Discussions — Acklet' },
      { path: 'community/discussions/:id', loadComponent: () => import('./pages/community/discussion-details/discussion-details').then(m => m.CommunityDiscussionDetailsComponent) },
      { path: 'community/showcase', loadComponent: () => import('./pages/community/showcase/showcase').then(m => m.CommunityShowcaseComponent), title: 'Showcase — Acklet' },
      { path: 'community/features', loadComponent: () => import('./pages/community/features/features').then(m => m.CommunityFeaturesComponent), title: 'Feature Requests — Acklet' },
      { path: 'community/help', loadComponent: () => import('./pages/community/help/help').then(m => m.CommunityHelpComponent), title: 'Help & Support — Acklet' },
      
      // Blog
      { path: 'blog', loadComponent: () => import('./pages/blog/articles/articles').then(m => m.BlogArticlesComponent), title: 'Blog — Acklet' },
      { path: 'blog/:slug', loadComponent: () => import('./pages/blog/article-details/article-details').then(m => m.BlogArticleDetailsComponent) },
    ],
  },

  // --- Standalone Tool Applications (Pure Tool UI, No Platform Shell/Navbar) ---
  // tools/json-formatter is now part of the Tools Hub — redirect there
  { path: 'tools/json-formatter', component: ToolsRedirectComponent },

  // --- Standalone Auth Pages (No Navbar / No Main Footer) ---
  { path: 'login', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'signup', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'register', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'auth/login', loadComponent: () => import('./pages/auth/login/login').then(m => m.LoginComponent), title: 'Log In — Acklet' },
  { path: 'auth/callback', loadComponent: () => import('./pages/auth/callback/callback').then(m => m.AuthCallbackComponent), title: 'Authenticating — Acklet' },
  { path: 'auth/onboarding', loadComponent: () => import('./pages/auth/onboarding/onboarding').then(m => m.OnboardingComponent), title: 'Personalize Your Workspace — Acklet' },
  { path: 'auth/github/callback', loadComponent: () => import('./pages/auth/github-callback/github-callback').then(m => m.GitHubCallbackComponent), title: 'Connecting GitHub — Acklet' },

  // --- Authenticated Workspace Pages under sidebar layout shell ---
  {
    path: 'workspace',
    loadComponent: () => import('./layout/shell/shell').then(m => m.ShellLayoutComponent),
    canActivate: [authGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/workspace/dashboard/dashboard').then(m => m.WorkspaceDashboardComponent), title: 'Overview — Acklet' },
      { path: 'projects', redirectTo: 'repositories', pathMatch: 'full' },
      { path: 'tools/import', loadComponent: () => import('./pages/workspace/projects/import/import').then(m => m.ProjectImportComponent), title: 'Import Repository — Acklet' },
      { path: 'projects/import', redirectTo: 'tools/import', pathMatch: 'full' },
      { path: 'projects/publish/:repoId', loadComponent: () => import('./pages/workspace/projects/publish-wizard/publish-wizard').then(m => m.PublishWizardComponent), title: 'Publish Tool — Acklet' },
      { path: 'projects/review/:toolId', loadComponent: () => import('./pages/workspace/projects/publish-preview/publish-preview').then(m => m.PublishPreviewComponent), title: 'Review & Publish — Acklet' },
      { path: 'repositories', loadComponent: () => import('./pages/workspace/repositories/repositories').then(m => m.WorkspaceRepositoriesComponent), title: 'Repositories — Acklet' },
      { path: 'tools', loadComponent: () => import('./pages/workspace/tools/tools').then(m => m.WorkspaceToolsComponent), title: 'Tools — Acklet' },
      { path: 'store', loadComponent: () => import('./pages/workspace/store/store').then(m => m.WorkspaceStoreComponent), title: 'Store — Acklet' },
      { path: 'tools/manage/:id', loadComponent: () => import('./pages/workspace/tools/tool-manage/tool-manage').then(m => m.ToolManageComponent), title: 'Manage Tool — Acklet' },
      { path: 'ai-jobs', loadComponent: () => import('./pages/workspace/ai-jobs/ai-jobs').then(m => m.AIJobsComponent), title: 'AI Jobs — Acklet' },
      { path: 'analytics', loadComponent: () => import('./pages/workspace/analytics/analytics').then(m => m.WorkspaceAnalyticsComponent), title: 'Analytics — Acklet' },
      { path: 'favorites', loadComponent: () => import('./pages/workspace/favorites/favorites').then(m => m.WorkspaceFavoritesComponent), title: 'Favorites — Acklet' },
      { path: 'history', loadComponent: () => import('./pages/workspace/history/history').then(m => m.WorkspaceHistoryComponent), title: 'History — Acklet' },
      { path: 'collections', loadComponent: () => import('./pages/workspace/collections/collections').then(m => m.WorkspaceCollectionsComponent), title: 'Collections — Acklet' },
      { path: 'notifications', loadComponent: () => import('./pages/workspace/notifications/notifications').then(m => m.WorkspaceNotificationsComponent), title: 'Notifications — Acklet' },
      { path: 'publisher', loadComponent: () => import('./pages/workspace/publisher/publisher').then(m => m.PublisherWorkspaceComponent), canActivate: [publisherGuard], title: 'Publisher Workspace — Acklet' },
      { path: 'admin', loadComponent: () => import('./pages/workspace/admin/admin').then(m => m.AdminWorkspaceComponent), canActivate: [adminGuard], title: 'Admin Workspace — Acklet' },
      { path: 'settings', loadComponent: () => import('./pages/workspace/settings/settings').then(m => m.WorkspaceSettingsComponent), title: 'Settings — Acklet' },
      { path: 'profile', loadComponent: () => import('./pages/workspace/profile/profile').then(m => m.WorkspaceProfileComponent), title: 'Profile — Acklet' },
    ]
  },

  { path: '**', loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFoundComponent), title: '404 — Acklet' },
];
