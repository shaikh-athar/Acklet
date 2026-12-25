// apps/tool-resume-checker/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAckletI18n } from '@acklet/tool-shell';
import { AppComponent } from './app/app.component';
import { resumeCheckerRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch()),
    provideRouter(resumeCheckerRoutes),
  ],
}).catch((err) => console.error('[Tool Resume ATS Checker Bootstrap Error]', err));
