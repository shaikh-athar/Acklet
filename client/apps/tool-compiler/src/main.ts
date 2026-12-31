// apps/tool-compiler/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAckletI18n } from '@acklet/tool-shell';
import { AppComponent } from './app/app.component';
import { compilerRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch()),
    provideRouter(compilerRoutes),
  ],
}).catch(err => console.error('[Tool Compiler Bootstrap Error]', err));
