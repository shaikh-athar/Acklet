// apps/tool-audio-trimmer/src/routes.ts
import { Routes } from '@angular/router';

export const AUDIO_TRIMMER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/audio-trimmer-landing.component').then(
        (m) => m.AudioTrimmerLandingComponent
      ),
    title: 'audio-trimmer.audioTrimmer.audioTrimmerAcklet',
  },
  {
    path: 'input',
    loadComponent: () =>
      import('./pages/audio-trimmer-input.component').then(
        (m) => m.AudioTrimmerInputComponent
      ),
    title: 'audio-trimmer.routes.audioTrimmerUploadTrimAcklet',
  },
  {
    path: 'output',
    loadComponent: () =>
      import('./pages/audio-trimmer-output.component').then(
        (m) => m.AudioTrimmerOutputComponent
      ),
    title: 'audio-trimmer.routes.audioTrimmerOutputAcklet',
  },
  {
    path: ':operationSlug',
    loadComponent: () =>
      import('./pages/audio-trimmer-landing.component').then(
        (m) => m.AudioTrimmerLandingComponent
      ),
  },
];

/**
 * Unified same-origin route tree hosting both Audio Trimmer and Audio Converter
 * under one router and shared AudioFileStoreService instance.
 */
export const audioSuiteRoutes: Routes = [
  {
    path: 'audio-trimmer',
    children: AUDIO_TRIMMER_SCREEN_ROUTES,
  },
  {
    path: 'tools/audio-trimmer',
    children: AUDIO_TRIMMER_SCREEN_ROUTES,
  },
  {
    path: 'trim-audio',
    redirectTo: 'audio-trimmer',
    pathMatch: 'prefix',
  },
  {
    path: 'tools/trim-audio',
    redirectTo: 'tools/audio-trimmer',
    pathMatch: 'prefix',
  },
  {
    path: 'audio-converter',
    loadChildren: () =>
      import('../../tool-audio-converter/src/routes').then(
        (m) => m.AUDIO_CONVERTER_SCREEN_ROUTES
      ),
  },
  {
    path: 'tools/audio-converter',
    loadChildren: () =>
      import('../../tool-audio-converter/src/routes').then(
        (m) => m.AUDIO_CONVERTER_SCREEN_ROUTES
      ),
  },
  ...AUDIO_TRIMMER_SCREEN_ROUTES,
  { path: '**', redirectTo: 'audio-trimmer' },
];

export const audioTrimmerRoutes: Routes = audioSuiteRoutes;
