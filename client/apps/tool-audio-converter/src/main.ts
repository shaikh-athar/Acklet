// apps/tool-audio-converter/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { audioConverterRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withFetch()), provideRouter(audioConverterRoutes)],
}).catch((err) => console.error('[Tool Audio Converter Bootstrap Error]', err));
