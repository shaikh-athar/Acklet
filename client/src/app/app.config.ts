import { ApplicationConfig, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { CLOUD_AUTH_TOKEN_PROVIDER, provideAckletI18n } from '@acklet/tool-shell';

import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { AuthService } from './core/services/auth.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor])),
    ...provideAckletI18n(),
    {
      provide: CLOUD_AUTH_TOKEN_PROVIDER,
      useFactory: () => {
        const auth = inject(AuthService);
        return () => auth.getAccessToken();
      }
    }
  ],
};
