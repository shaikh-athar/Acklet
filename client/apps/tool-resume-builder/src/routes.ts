// apps/tool-resume-builder/src/routes.ts
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { ResumeCoverLetterNewComponent } from './pages/resume-cover-letter-new.component';
import { ResumeCoverLetterResultComponent } from './pages/resume-cover-letter-result.component';
import { ResumeInputComponent } from './pages/resume-input.component';
import { ResumeLandingComponent } from './pages/resume-landing.component';
import { ResumeOutputComponent } from './pages/resume-output.component';
import { ResumeTemplateChooserComponent } from './pages/resume-template-chooser.component';
import { ResumeOnboardingShellComponent } from './components/onboarding/resume-onboarding-shell.component';
import { OnboardingUploadComponent } from './components/onboarding/onboarding-upload.component';
import { OnboardingScoreComponent } from './components/onboarding/onboarding-score.component';
import { OnboardingPositionComponent } from './components/onboarding/onboarding-position.component';
import { OnboardingTemplateComponent } from './components/onboarding/onboarding-template.component';
import { OnboardingCelebrateComponent } from './components/onboarding/onboarding-celebrate.component';
import { OnboardingEditorComponent } from './components/onboarding/onboarding-editor.component';
import { ResumeOnboardingService } from './services/resume-onboarding.service';

const requireOnboardingParsedGuard: CanActivateFn = (_route, routerState) => {
  const onboarding = inject(ResumeOnboardingService);
  const router = inject(Router);
  if (onboarding.hasParsedResume()) return true;
  const clean = routerState.url.split('?')[0].split('#')[0];
  if (clean.startsWith('/tools/resume-builder')) return router.parseUrl('/tools/resume-builder/start');
  if (clean.startsWith('/resume-builder')) return router.parseUrl('/resume-builder/start');
  return router.parseUrl('/start');
};

export const RESUME_BUILDER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    component: ResumeLandingComponent,
    title: 'Resume Builder — Acklet',
  },
  {
    path: 'start',
    component: ResumeOnboardingShellComponent,
    children: [
      {
        path: '',
        component: OnboardingUploadComponent,
        title: 'Guided Resume Setup — Resume Builder | Acklet',
      },
      {
        path: 'score',
        component: OnboardingScoreComponent,
        canActivate: [requireOnboardingParsedGuard],
        title: 'Resume Score — Resume Builder | Acklet',
      },
      {
        path: 'position',
        component: OnboardingPositionComponent,
        canActivate: [requireOnboardingParsedGuard],
        title: 'Target Position — Resume Builder | Acklet',
      },
      {
        path: 'template',
        component: OnboardingTemplateComponent,
        canActivate: [requireOnboardingParsedGuard],
        title: 'Choose Template — Resume Builder | Acklet',
      },
      {
        path: 'celebrate',
        component: OnboardingCelebrateComponent,
        canActivate: [requireOnboardingParsedGuard],
        title: 'Ready — Resume Builder | Acklet',
      },
      {
        path: 'editor',
        component: OnboardingEditorComponent,
        canActivate: [requireOnboardingParsedGuard],
        title: 'Style & Preview — Resume Builder | Acklet',
      },
    ],
  },
  {
    path: 'templates',
    component: ResumeTemplateChooserComponent,
    title: 'Resume Builder — Choose Template | Acklet',
  },
  {
    path: 'input',
    component: ResumeInputComponent,
    title: 'Resume Builder — Edit Details | Acklet',
  },
  {
    path: 'output',
    component: ResumeOutputComponent,
    title: 'Resume Builder — Preview & ATS Score | Acklet',
  },
  {
    path: 'cover-letter/new',
    component: ResumeCoverLetterNewComponent,
    title: 'Resume Builder — New Cover Letter | Acklet',
  },
  {
    path: 'cover-letter/result',
    component: ResumeCoverLetterResultComponent,
    title: 'Resume Builder — Cover Letter | Acklet',
  },
  {
    path: 'cover-letter',
    redirectTo: 'cover-letter/new',
    pathMatch: 'full',
  },
];

export const resumeBuilderRoutes: Routes = [
  {
    path: 'resume-builder',
    children: RESUME_BUILDER_SCREEN_ROUTES,
  },
  {
    path: 'tools/resume-builder',
    children: RESUME_BUILDER_SCREEN_ROUTES,
  },
  ...RESUME_BUILDER_SCREEN_ROUTES,
  { path: '**', redirectTo: '' },
];
