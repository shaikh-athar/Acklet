// apps/tool-audio-trimmer/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { audioTrimmerRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withFetch()), provideRouter(audioTrimmerRoutes)],
}).catch((err) => console.error('[Tool Audio Trimmer Bootstrap Error]', err));
