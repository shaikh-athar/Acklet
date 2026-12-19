// apps/tool-pdf/src/routes.ts
import { Routes } from '@angular/router';
import { PdfMergePageComponent } from './pages/pdf-merge-page.component';
import { PdfSplitPageComponent } from './pages/pdf-split-page.component';
import { PdfCompressPageComponent } from './pages/pdf-compress-page.component';
import { PdfOrganizePageComponent } from './pages/pdf-organize-page.component';
import { PdfCropPageComponent } from './pages/pdf-crop-page.component';

export const pdfRoutes: Routes = [
  { path: 'pdf-merge', component: PdfMergePageComponent, title: 'PDF Merge — Combine PDFs in Order | Acklet' },
  { path: 'pdf-split', component: PdfSplitPageComponent, title: 'PDF Split — Extract & Split PDF Pages | Acklet' },
  { path: 'pdf-compress', component: PdfCompressPageComponent, title: 'PDF Compress — Make PDFs Smaller | Acklet' },
  { path: 'pdf-organize', component: PdfOrganizePageComponent, title: 'PDF Organize — Reorder, Rotate & Delete Pages | Acklet' },
  { path: 'pdf-crop', component: PdfCropPageComponent, title: 'PDF Crop — Trim Margins & Rotate PDF Pages | Acklet' },
  { path: '', component: PdfMergePageComponent, title: 'PDF Merge — Combine PDFs in Order | Acklet' },
  { path: '**', redirectTo: '' }
];
