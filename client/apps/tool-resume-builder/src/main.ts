// apps/tool-resume-builder/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAckletI18n } from '@acklet/tool-shell';
import { AppComponent } from './app/app.component';
import { resumeBuilderRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch()),
    provideRouter(resumeBuilderRoutes),
  ],
}).catch((err) => console.error('[Tool Resume Builder Bootstrap Error]', err));
