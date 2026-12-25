// apps/tool-resume-builder/src/routes.ts
import { Routes } from '@angular/router';
import { ResumeCoverLetterNewComponent } from './pages/resume-cover-letter-new.component';
import { ResumeCoverLetterResultComponent } from './pages/resume-cover-letter-result.component';
import { ResumeInputComponent } from './pages/resume-input.component';
import { ResumeLandingComponent } from './pages/resume-landing.component';
import { ResumeOutputComponent } from './pages/resume-output.component';

export const RESUME_BUILDER_SCREEN_ROUTES: Routes = [
  {
    path: '',
    component: ResumeLandingComponent,
    title: 'Resume Builder — Acklet',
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
