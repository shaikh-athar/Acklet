// apps/tool-resume-checker/src/routes.ts
import { Routes } from '@angular/router';
import { CheckerInputComponent } from './pages/checker-input.component';
import { CheckerAnalyzeComponent } from './pages/checker-analyze.component';
import { CheckerReportComponent } from './pages/checker-report.component';

export const RESUME_CHECKER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    component: CheckerInputComponent,
    title: 'Resume ATS Checker — Acklet',
  },
  {
    path: 'analyze',
    component: CheckerAnalyzeComponent,
    title: 'Analyzing Resume — Resume ATS Checker | Acklet',
  },
  {
    path: 'report',
    component: CheckerReportComponent,
    title: 'ATS Report — Resume ATS Checker | Acklet',
  },
];

export const resumeCheckerRoutes: Routes = [
  {
    path: 'resume-checker',
    children: RESUME_CHECKER_SCREEN_ROUTES,
  },
  {
    path: 'tools/resume-checker',
    children: RESUME_CHECKER_SCREEN_ROUTES,
  },
  ...RESUME_CHECKER_SCREEN_ROUTES,
  { path: '**', redirectTo: '' },
];
