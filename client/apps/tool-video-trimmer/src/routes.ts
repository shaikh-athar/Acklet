import { Routes } from '@angular/router';

const loadToolComponent = () =>
  import('./pages/video-trimmer.component').then((m) => m.VideoTrimmerComponent);

export const videoTrimmerRoutes: Routes = [
  {
    path: 'gif-maker',
    loadComponent: loadToolComponent,
    title: 'GIF Maker — Acklet',
  },
  {
    path: 'tools/gif-maker',
    loadComponent: loadToolComponent,
    title: 'GIF Maker — Acklet',
  },
  {
    path: 'video-to-gif',
    redirectTo: 'gif-maker',
    pathMatch: 'prefix',
  },
  {
    path: 'mp4-to-gif',
    redirectTo: 'gif-maker',
    pathMatch: 'prefix',
  },
  {
    path: 'video-trimmer-gif-maker',
    redirectTo: 'gif-maker',
    pathMatch: 'prefix',
  },
  {
    path: 'video-trimmer',
    loadComponent: loadToolComponent,
    title: 'Video Editor — Acklet',
  },
  {
    path: 'tools/video-trimmer',
    loadComponent: loadToolComponent,
    title: 'Video Editor — Acklet',
  },
  {
    path: 'trim-video',
    redirectTo: 'video-trimmer',
    pathMatch: 'prefix',
  },
  {
    path: 'video-editor',
    redirectTo: 'video-trimmer',
    pathMatch: 'prefix',
  },
  {
    path: '',
    loadComponent: loadToolComponent,
    title: 'Video Editor — Acklet',
  },
  { path: '**', redirectTo: '' },
];
