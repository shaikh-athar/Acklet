// apps/tool-urlshortener/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAckletI18n } from '@acklet/tool-shell';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { shortenerErrorInterceptor } from './services/shortener-error.interceptor';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch(), withInterceptors([shortenerErrorInterceptor]))
  ]
}).catch(err => console.error('[URL Shortener Bootstrap Error]', err));
