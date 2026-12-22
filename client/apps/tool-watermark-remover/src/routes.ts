// apps/tool-watermark-remover/src/routes.ts
import { Routes } from '@angular/router';

export const WATERMARK_REMOVER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/wm-remover-landing.component').then(
        (m) => m.WmRemoverLandingComponent
      ),
    title: 'watermark-remover.wmRemover.watermarkRemoverAcklet',
  },
  {
    path: 'upload',
    loadComponent: () =>
      import('./pages/wm-remover-input.component').then(
        (m) => m.WmRemoverInputComponent
      ),
    title: 'watermark-remover.routes.watermarkRemoverUploadAcklet',
  },
  {
    path: 'result',
    loadComponent: () =>
      import('./pages/wm-remover-output.component').then(
        (m) => m.WmRemoverOutputComponent
      ),
    title: 'watermark-remover.routes.watermarkRemoverOutputAcklet',
  },
];

export const watermarkRemoverRoutes: Routes = [
  {
    path: 'watermark-remover',
    children: WATERMARK_REMOVER_SCREEN_ROUTES,
  },
  {
    path: 'tools/watermark-remover',
    children: WATERMARK_REMOVER_SCREEN_ROUTES,
  },
  {
    path: 'watermark',
    redirectTo: 'watermark-remover',
    pathMatch: 'prefix',
  },
  ...WATERMARK_REMOVER_SCREEN_ROUTES,
  { path: '**', redirectTo: '' },
];
