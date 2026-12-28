// apps/tool-resume-checker/src/routes.ts
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { CheckerInputComponent } from './pages/checker-input.component';
import { CheckerAnalyzeComponent } from './pages/checker-analyze.component';
import { CheckerReportComponent } from './pages/checker-report.component';
import { CheckerPositionComponent } from './pages/checker-position.component';
import { CheckerTemplateComponent } from './pages/checker-template.component';
import { CheckerReadyComponent } from './pages/checker-ready.component';
import { ResumeCheckerStateService } from './services/resume-checker-state.service';

const requireResumeFileGuard: CanActivateFn = (_route, routerState) => {
  const state = inject(ResumeCheckerStateService);
  const router = inject(Router);
  if (state.selectedFile()) return true;
  return router.parseUrl(state.buildLandingUrlFromPath(routerState.url));
};

const requireResumeReportGuard: CanActivateFn = (_route, routerState) => {
  const state = inject(ResumeCheckerStateService);
  const router = inject(Router);
  if (state.report()) return true;
  return router.parseUrl(state.buildLandingUrlFromPath(routerState.url));
};

export const RESUME_CHECKER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    component: CheckerInputComponent,
    title: 'Resume ATS Checker — Acklet',
  },
  {
    path: 'analyze',
    component: CheckerAnalyzeComponent,
    canActivate: [requireResumeFileGuard],
    title: 'Analyzing Resume — Resume ATS Checker | Acklet',
  },
  {
    path: 'report',
    component: CheckerReportComponent,
    canActivate: [requireResumeReportGuard],
    title: 'ATS Score — Resume ATS Checker | Acklet',
  },
  {
    path: 'position',
    component: CheckerPositionComponent,
    canActivate: [requireResumeReportGuard],
    title: 'Select Position — Resume ATS Checker | Acklet',
  },
  {
    path: 'template',
    component: CheckerTemplateComponent,
    canActivate: [requireResumeReportGuard],
    title: 'Select Template — Resume ATS Checker | Acklet',
  },
  {
    path: 'ready',
    component: CheckerReadyComponent,
    canActivate: [requireResumeReportGuard],
    title: 'Fixed Resume Ready — Resume ATS Checker | Acklet',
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
