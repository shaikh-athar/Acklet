// apps/tool-background-remover/src/routes.ts
import { Routes } from '@angular/router';

export const BACKGROUND_REMOVER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/bg-remover-landing.component').then(
        (m) => m.BgRemoverLandingComponent
      ),
    title: 'Background Remover — Acklet',
  },
  {
    path: 'upload',
    loadComponent: () =>
      import('./pages/bg-remover-input.component').then(
        (m) => m.BgRemoverInputComponent
      ),
    title: 'Background Remover — Upload & Configure | Acklet',
  },
  {
    path: 'result',
    loadComponent: () =>
      import('./pages/bg-remover-output.component').then(
        (m) => m.BgRemoverOutputComponent
      ),
    title: 'Background Remover — Result | Acklet',
  },
];

export const backgroundRemoverRoutes: Routes = [
  {
    path: 'background-remover',
    children: BACKGROUND_REMOVER_SCREEN_ROUTES,
  },
  {
    path: 'tools/background-remover',
    children: BACKGROUND_REMOVER_SCREEN_ROUTES,
  },
  {
    path: 'remove-bg',
    redirectTo: 'background-remover',
    pathMatch: 'prefix',
  },
  ...BACKGROUND_REMOVER_SCREEN_ROUTES,
  { path: '**', redirectTo: '' },
];
