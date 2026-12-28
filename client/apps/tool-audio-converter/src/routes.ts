// apps/tool-audio-converter/src/routes.ts
import { Routes } from '@angular/router';

export const AUDIO_CONVERTER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/audio-converter-landing.component').then(
        (m) => m.AudioConverterLandingComponent
      ),
    title: 'audio-converter.audioConverter.audioConverterAcklet',
  },
  {
    path: 'input',
    loadComponent: () =>
      import('./pages/audio-converter-input.component').then(
        (m) => m.AudioConverterInputComponent
      ),
    title: 'audio-converter.routes.audioConverterUploadFormatAcklet',
  },
  {
    path: 'output',
    loadComponent: () =>
      import('./pages/audio-converter-output.component').then(
        (m) => m.AudioConverterOutputComponent
      ),
    title: 'audio-converter.routes.audioConverterOutputAcklet',
  },
  {
    path: ':operationSlug',
    loadComponent: () =>
      import('./pages/audio-converter-landing.component').then(
        (m) => m.AudioConverterLandingComponent
      ),
  },
];

export const audioConverterRoutes: Routes = [
  {
    path: 'audio-converter',
    children: AUDIO_CONVERTER_SCREEN_ROUTES,
  },
  {
    path: 'tools/audio-converter',
    children: AUDIO_CONVERTER_SCREEN_ROUTES,
  },
  {
    path: 'audio-trimmer',
    loadChildren: () =>
      import('../../tool-audio-trimmer/src/routes').then(
        (m) => m.AUDIO_TRIMMER_SCREEN_ROUTES
      ),
  },
  {
    path: 'tools/audio-trimmer',
    loadChildren: () =>
      import('../../tool-audio-trimmer/src/routes').then(
        (m) => m.AUDIO_TRIMMER_SCREEN_ROUTES
      ),
  },
  ...AUDIO_CONVERTER_SCREEN_ROUTES,
  { path: '**', redirectTo: 'audio-converter' },
];
