import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideAckletI18n } from '@acklet/tool-shell';
import { AppComponent } from './app/app.component';
import { translateFilesRoutes } from './routes';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch()),
    provideRouter(translateFilesRoutes),
  ],
}).catch((err) => console.error('[Tool Translate Files Bootstrap Error]', err));
