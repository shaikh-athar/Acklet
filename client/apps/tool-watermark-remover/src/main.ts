// apps/tool-watermark-remover/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { watermarkRemoverRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withFetch()), provideRouter(watermarkRemoverRoutes)],
}).catch((err) => console.error('[Tool Watermark Remover Bootstrap Error]', err));
