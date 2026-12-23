// apps/tool-pdf/src/routes.ts
import { Routes } from '@angular/router';
import { PdfMergePageComponent } from './pages/pdf-merge-page.component';
import { PdfSplitPageComponent } from './pages/pdf-split-page.component';
import { PdfCompressPageComponent } from './pages/pdf-compress-page.component';
import { PdfOrganizePageComponent } from './pages/pdf-organize-page.component';
import { PdfCropPageComponent } from './pages/pdf-crop-page.component';

export const pdfRoutes: Routes = [
  { path: 'pdf-merge', component: PdfMergePageComponent, title: 'pdf.routes.pdfMergeCombinePdfsInOrder' },
  { path: 'pdf-split', component: PdfSplitPageComponent, title: 'pdf.routes.pdfSplitExtractSplitPdfPages' },
  { path: 'pdf-compress', component: PdfCompressPageComponent, title: 'pdf.routes.pdfCompressMakePdfsSmallerAcklet' },
  { path: 'pdf-organize', component: PdfOrganizePageComponent, title: 'pdf.routes.pdfOrganizeReorderRotateDeletePages' },
  { path: 'pdf-crop', component: PdfCropPageComponent, title: 'pdf.routes.pdfCropTrimMarginsRotatePdf' },
  { path: '', component: PdfMergePageComponent, title: 'pdf.routes.pdfMergeCombinePdfsInOrder' },
  { path: '**', redirectTo: '' }
];
