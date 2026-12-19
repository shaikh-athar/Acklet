// src/app/app.routes.ts
import { Routes } from '@angular/router';
import { authGuard, publisherGuard, adminGuard, airvaultEnabledGuard } from './core/auth/auth.guard';
import { ToolsRedirectComponent } from './pages/tools-redirect/tools-redirect';

export const routes: Routes = [
  // --- AirVault (Gated by AIRVAULT_ENABLED; disabled -> /airvault returns 404, /tools/app/airvault redirects to Tools Hub) ---
  {
    path: 'airvault',
    canMatch: [airvaultEnabledGuard],
    loadComponent: () => import('../tools/airvault/airvault.component').then(m => m.AirVaultComponent),
    title: 'AirVault — Acklet'
  },
  {
    path: 'tools/app/airvault',
    canMatch: [airvaultEnabledGuard],
    loadComponent: () => import('../tools/airvault/airvault.component').then(m => m.AirVaultComponent),
    title: 'AirVault — Acklet'
  },

  // --- Legacy Portal Tool Paths → Forward to Single Path-Based Tools Host (tools.acklet.com/<toolname>) ---
  { path: 'qr', component: ToolsRedirectComponent },
  { path: 'qr-generator', component: ToolsRedirectComponent },
  { path: 'qr-generator/view/:code', component: ToolsRedirectComponent },
  { path: 'qr-generator/notes/:code', component: ToolsRedirectComponent },
  { path: 'notes/:code', redirectTo: 'qr-generator/notes/:code', pathMatch: 'full' },
  { path: 'barcode', component: ToolsRedirectComponent },
  { path: 'barcode/:slug', component: ToolsRedirectComponent },
  { path: 'barcode-generator', component: ToolsRedirectComponent },
  { path: 'barcode-generator/:slug', component: ToolsRedirectComponent },
  { path: 'clipboard', component: ToolsRedirectComponent },
  { path: 'online-clipboard', redirectTo: 'clipboard', pathMatch: 'full' },
  { path: 'datalens', component: ToolsRedirectComponent },
  { path: 'data-lens', redirectTo: 'datalens', pathMatch: 'full' },
  { path: 'json-formatter', redirectTo: 'datalens', pathMatch: 'full' },
  { path: 'url-shortener', component: ToolsRedirectComponent },
  { path: 'urlshortener', redirectTo: 'url-shortener', pathMatch: 'full' },
  { path: 'short', redirectTo: 'url-shortener', pathMatch: 'full' },
  { path: 'temp-email', component: ToolsRedirectComponent },
  { path: 'temp-mail', redirectTo: 'temp-email', pathMatch: 'full' },
  { path: 'mail', redirectTo: 'temp-email', pathMatch: 'full' },
  { path: 'file-converter', component: ToolsRedirectComponent },
  { path: 'converter', redirectTo: 'file-converter', pathMatch: 'full' },
  { path: 'convert/:pair', component: ToolsRedirectComponent },
  { path: 'image-converter', component: ToolsRedirectComponent },
  { path: 'img-converter', redirectTo: 'image-converter', pathMatch: 'full' },
  { path: 'image-compressor', component: ToolsRedirectComponent },
  { path: 'img-compressor', redirectTo: 'image-compressor', pathMatch: 'full' },
  { path: 'imagecompressor', redirectTo: 'image-compressor', pathMatch: 'full' },
  { path: 'color-studio', component: ToolsRedirectComponent },
  { path: 'color-studio/:module', component: ToolsRedirectComponent },
  { path: 'colorstudio', redirectTo: 'color-studio', pathMatch: 'full' },
  { path: 'color-picker', redirectTo: 'color-studio/color-picker', pathMatch: 'full' },
  { path: 'image-extractor', redirectTo: 'color-studio/image-extractor', pathMatch: 'full' },
  { path: 'gradient-generator', redirectTo: 'color-studio/gradient-generator', pathMatch: 'full' },
  { path: 'contrast-checker', redirectTo: 'color-studio/contrast-checker', pathMatch: 'full' },
  { path: 'palette-generator', redirectTo: 'color-studio/palette-generator', pathMatch: 'full' },
  { path: 'vision-simulator', redirectTo: 'color-studio/vision-simulator', pathMatch: 'full' },
  { path: 'device-studio', component: ToolsRedirectComponent },
  { path: 'device-studio/:module', component: ToolsRedirectComponent },
  { path: 'devicestudio', redirectTo: 'device-studio', pathMatch: 'full' },
  { path: 'webcam-test', redirectTo: 'device-studio/webcam', pathMatch: 'full' },
  { path: 'webcam', redirectTo: 'device-studio/webcam', pathMatch: 'full' },
  { path: 'mic-test', redirectTo: 'device-studio/microphone', pathMatch: 'full' },
  { path: 'microphone-test', redirectTo: 'device-studio/microphone', pathMatch: 'full' },
  { path: 'speaker-test', redirectTo: 'device-studio/speaker', pathMatch: 'full' },
  { path: 'audio-test', redirectTo: 'device-studio/speaker', pathMatch: 'full' },
  { path: 'speed-test', redirectTo: 'device-studio/speed', pathMatch: 'full' },
  { path: 'ip-checker', redirectTo: 'device-studio/ip', pathMatch: 'full' },
  { path: 'ip-lookup', redirectTo: 'device-studio/ip', pathMatch: 'full' },
  { path: 'screen-test', redirectTo: 'device-studio/screen', pathMatch: 'full' },
  { path: 'screenshare-test', redirectTo: 'device-studio/screen', pathMatch: 'full' },
  { path: 'timezone-converter', component: ToolsRedirectComponent },
  { path: 'timezone', redirectTo: 'timezone-converter', pathMatch: 'full' },
  { path: 'watermark-remover', component: ToolsRedirectComponent },
  { path: 'watermark', redirectTo: 'watermark-remover', pathMatch: 'full' },
  { path: 'pdf-merge', component: ToolsRedirectComponent },
  { path: 'merge-pdf', redirectTo: 'pdf-merge', pathMatch: 'full' },
  { path: 'pdf-split', component: ToolsRedirectComponent },
  { path: 'split-pdf', redirectTo: 'pdf-split', pathMatch: 'full' },
  { path: 'pdf-compress', component: ToolsRedirectComponent },
  { path: 'compress-pdf', redirectTo: 'pdf-compress', pathMatch: 'full' },
  { path: 'pdf-organize', component: ToolsRedirectComponent },
  { path: 'organize-pdf', redirectTo: 'pdf-organize', pathMatch: 'full' },
  { path: 'pdf-crop', component: ToolsRedirectComponent },
  { path: 'crop-pdf', redirectTo: 'pdf-crop', pathMatch: 'full' },
  { path: 'passport-photo', component: ToolsRedirectComponent },
  { path: 'passport', redirectTo: 'passport-photo', pathMatch: 'full' },
  { path: 'passport-resizer', redirectTo: 'passport-photo', pathMatch: 'full' },
  { path: 'photo-metadata', component: ToolsRedirectComponent },
  { path: 'metadata-remover', redirectTo: 'photo-metadata', pathMatch: 'full' },
  { path: 'exif-remover', redirectTo: 'photo-metadata', pathMatch: 'full' },
  { path: 'audio-trimmer', component: ToolsRedirectComponent },
  { path: 'audio-trimmer/:sub', component: ToolsRedirectComponent },
  { path: 'trim-audio', redirectTo: 'audio-trimmer', pathMatch: 'full' },
  { path: 'audio-converter', component: ToolsRedirectComponent },
  { path: 'audio-converter/:sub', component: ToolsRedirectComponent },
  { path: 'translate-files', component: ToolsRedirectComponent },
  { path: 'translate-files/:sub', component: ToolsRedirectComponent },
  { path: 'file-translator', redirectTo: 'translate-files', pathMatch: 'full' },

  // --- Public Pages under main header/navbar layout ---
  {
    path: '',
    loadComponent: () => import('./layout/main-layout/main-layout').then(m => m.MainLayoutComponent),
    children: [
      { path: '', loadComponent: () => import('./pages/home/home').then(m => m.HomeComponent), title: 'Acklet — Solve digital problems, instantly' },

      // Tools → forward every /tools/** path to the Tools Host (tools.acklet.com/<toolname>)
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
