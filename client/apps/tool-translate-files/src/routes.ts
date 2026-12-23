import { Routes } from '@angular/router';

export const TRANSLATE_FILES_SCREEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/translate-landing.component').then((m) => m.TranslateLandingComponent),
    title: 'Translate Files — Acklet',
  },
  {
    path: 'input',
    loadComponent: () =>
      import('./pages/translate-input.component').then((m) => m.TranslateInputComponent),
    title: 'Translate Files — Upload & Configure | Acklet',
  },
  {
    path: 'output',
    loadComponent: () =>
      import('./pages/translate-output.component').then((m) => m.TranslateOutputComponent),
    title: 'Translate Files — Results & QA | Acklet',
  },
];

export const translateFilesRoutes: Routes = [
  {
    path: 'translate-files',
    children: TRANSLATE_FILES_SCREEN_ROUTES,
  },
  {
    path: 'tools/translate-files',
    children: TRANSLATE_FILES_SCREEN_ROUTES,
  },
  ...TRANSLATE_FILES_SCREEN_ROUTES,
  { path: '**', redirectTo: '' },
];
