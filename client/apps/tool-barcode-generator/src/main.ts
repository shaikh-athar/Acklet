// apps/tool-barcode-generator/src/main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideAckletI18n } from '@acklet/tool-shell';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [
    ...provideAckletI18n(),
    provideHttpClient(withFetch())
  ]
}).catch(err => console.error('[Tool Barcode Generator Bootstrap Error]', err));
