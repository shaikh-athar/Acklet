import {
  EnvironmentProviders,
  Injectable,
  Injector,
  Provider,
  inject,
  isDevMode,
  provideAppInitializer,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import {
  TRANSLOCO_MISSING_HANDLER,
  TranslocoMissingHandler,
  TranslocoMissingHandlerData,
  TranslocoLoader,
  Translation,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, catchError, from, of } from 'rxjs';
import { DEFAULT_LOCALE, SUPPORTED_LANGUAGES, resolveSupportedLanguage } from './languages.config';
import { EN_TRANSLATIONS } from './en';
import { LanguageService, isStagingEnvironment } from './language.service';

function lookupNestedKey(root: unknown, key: string): string | undefined {
  if (!root || typeof root !== 'object' || !key) return undefined;
  let cursor: unknown = root;
  for (const part of key.split('.')) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return typeof cursor === 'string' ? cursor : undefined;
}

/**
 * Loads ONLY the requested locale JSON on demand.
 * Production loads only approved `/assets/i18n/<lang>.json`; staging/dev can also load `/assets/i18n/draft/<lang>.json`.
 * English returns synchronously from bundled `en.json`.
 */
@Injectable({ providedIn: 'root' })
export class AckletTranslocoLoader implements TranslocoLoader {
  private readonly http = inject(HttpClient, { optional: true });

  getTranslation(lang: string): Observable<Translation> {
    const resolved = resolveSupportedLanguage(lang);
    if (resolved.code === DEFAULT_LOCALE) {
      return of(EN_TRANSLATIONS as unknown as Translation);
    }

    const staging = isStagingEnvironment();
    if (!resolved.approved && !staging) {
      return of({});
    }

    const url = resolved.approved
      ? `/assets/i18n/${encodeURIComponent(resolved.code)}.json`
      : `/assets/i18n/draft/${encodeURIComponent(resolved.code)}.json`;
    const fallbackDraftUrl =
      resolved.approved ? null : `/assets/i18n/${encodeURIComponent(resolved.code)}.json`;

    if (this.http) {
      return this.http.get<Translation>(url).pipe(
        catchError(() =>
          fallbackDraftUrl
            ? this.http!.get<Translation>(fallbackDraftUrl).pipe(catchError(() => of({})))
            : of({})
        )
      );
    }

    if (typeof fetch === 'function') {
      return from(
        fetch(url, { headers: { Accept: 'application/json' } })
          .then(async (res) => {
            if (res.ok) return (await res.json()) as Translation;
            if (fallbackDraftUrl) {
              const fb = await fetch(fallbackDraftUrl, { headers: { Accept: 'application/json' } });
              if (fb.ok) return (await fb.json()) as Translation;
            }
            return {};
          })
          .catch(() => ({}))
      );
    }

    return of({});
  }
}

@Injectable({ providedIn: 'root' })
export class AckletMissingHandler implements TranslocoMissingHandler {
  private readonly warned = new Set<string>();

  handle(key: string, data: TranslocoMissingHandlerData): string {
    const lang = data?.activeLang || DEFAULT_LOCALE;
    if (lang !== DEFAULT_LOCALE && isDevMode()) {
      const warnKey = `${lang}:${key}`;
      if (!this.warned.has(warnKey)) {
        this.warned.add(warnKey);
        console.warn(`[LanguageService] Missing translation key "${key}" for "${lang}". Falling back to English.`);
      }
    }
    return lookupNestedKey(EN_TRANSLATIONS, key) ?? key;
  }
}

@Injectable({ providedIn: 'root' })
export class AckletTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly injector = inject(Injector);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const raw = this.buildTitle(snapshot);
    if (raw) {
      // Resolve lazily via Injector to avoid Router -> TitleStrategy -> HttpClient interceptor -> Router NG0200 cycles
      const langSvc = this.injector.get(LanguageService);
      this.title.setTitle(langSvc.hasKey(raw) ? langSvc.translate(raw) : raw);
    }
  }
}

export function provideAckletI18n(): (Provider | EnvironmentProviders)[] {
  return [
    ...provideTransloco({
      config: {
        availableLangs: SUPPORTED_LANGUAGES.map((l) => l.code),
        defaultLang: DEFAULT_LOCALE,
        fallbackLang: DEFAULT_LOCALE,
        reRenderOnLangChange: true,
        prodMode: !isDevMode(),
        missingHandler: {
          logMissingKey: false,
          useFallbackTranslation: true,
        },
      },
      loader: AckletTranslocoLoader,
    }),
    {
      provide: TRANSLOCO_MISSING_HANDLER,
      useClass: AckletMissingHandler,
    },
    {
      provide: TitleStrategy,
      useClass: AckletTitleStrategy,
    },
    provideAppInitializer(() => inject(LanguageService).init()),
  ];
}
