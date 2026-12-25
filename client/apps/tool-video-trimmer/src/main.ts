import { bootstrapApplication } from '@angular/platform-browser';
import { provideAckletI18n } from '@acklet/tool-shell';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { videoTrimmerRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch()),
    provideRouter(videoTrimmerRoutes),
  ],
}).catch((err) => console.error('[Tool Video Trimmer Bootstrap Error]', err));
