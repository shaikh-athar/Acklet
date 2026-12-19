// apps/tool-background-remover/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { backgroundRemoverRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withFetch()), provideRouter(backgroundRemoverRoutes)],
}).catch((err) => console.error('[Tool Background Remover Bootstrap Error]', err));
