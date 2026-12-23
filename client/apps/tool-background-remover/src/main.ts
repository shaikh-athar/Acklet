// apps/tool-background-remover/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAckletI18n } from '@acklet/tool-shell';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { backgroundRemoverRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [...provideAckletI18n(), provideHttpClient(withFetch()), provideRouter(backgroundRemoverRoutes)],
}).catch((err) => console.error('[Tool Background Remover Bootstrap Error]', err));
