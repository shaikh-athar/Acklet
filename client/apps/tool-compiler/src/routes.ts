// apps/tool-compiler/src/routes.ts
import { Routes } from '@angular/router';

export const COMPILER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/compiler-input.component').then((m) => m.CompilerInputComponent),
    title: 'compiler.meta.inputTitle',
  },
  {
    path: 'input',
    redirectTo: '',
    pathMatch: 'full',
  },
  {
    path: 'output',
    loadComponent: () =>
      import('./pages/compiler-output.component').then((m) => m.CompilerOutputComponent),
    title: 'compiler.meta.outputTitle',
  },
];

export const compilerRoutes: Routes = [
  {
    path: 'c/:code',
    loadComponent: () =>
      import('./pages/compiler-share.component').then((m) => m.CompilerShareComponent),
    title: 'compiler.meta.outputTitle',
  },
  {
    path: 'compiler',
    children: COMPILER_SCREEN_ROUTES,
  },
  {
    path: 'tools/compiler',
    children: COMPILER_SCREEN_ROUTES,
  },
  ...COMPILER_SCREEN_ROUTES,
  { path: '**', redirectTo: '' },
];
