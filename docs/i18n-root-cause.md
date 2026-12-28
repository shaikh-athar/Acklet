# Acklet Platform i18n Root-Cause Analysis & Coverage Status

Measured via [`scripts/i18n-coverage.mjs`](../scripts/i18n-coverage.mjs) -> [`docs/i18n-coverage.json`](./i18n-coverage.json).

## Per-App Infrastructure Audit (Step 1: Providers, Pre-Render Init & Shared Service)

| App / Target | Shared Provider (`provideAckletI18n`) | Pre-Render Saved-Lang Init (`provideAppInitializer`) | Shared `LanguageService` (No Per-App Logic) | Remaining Heuristic Matches (HTML Text / Attr / TS UI) |
|---|---|---|---|---|
| `tool-audio-converter` | Yes | Yes | Yes (shared) | 4 / 0 / 2 |
| `tool-audio-trimmer` | Yes | Yes | Yes (shared) | 2 / 0 / 3 |
| `tool-background-remover` | Yes | Yes | Yes (shared) | 3 / 0 / 19 |
| `tool-barcode-generator` | Yes | Yes | Yes (shared) | 10 / 0 / 251 |
| `tool-color-studio` | Yes (via portal `main.ts` host) | Yes | Yes (shared) | 30 / 0 / 176 |
| `tool-datalens` | Yes | Yes | Yes (shared) | 19 / 0 / 106 |
| `tool-device-studio` | Yes (via portal `main.ts` host) | Yes | Yes (shared) | 29 / 0 / 91 |
| `tool-file-converter` | Yes | Yes | Yes (shared) | 21 / 0 / 625 |
| `tool-image-compressor` | Yes | Yes | Yes (shared) | 2 / 0 / 241 |
| `tool-online-clipboard` | Yes | Yes | Yes (shared) | 22 / 0 / 11 |
| `tool-passport-photo` | Yes | Yes | Yes (shared) | 13 / 0 / 59 |
| `tool-pdf` | Yes | Yes | Yes (shared) | 33 / 1 / 58 |
| `tool-photo-metadata` | Yes | Yes | Yes (shared) | 10 / 0 / 252 |
| `tool-qr-generator` | Yes | Yes | Yes (shared) | 20 / 15 / 119 |
| `tool-temp-email` | Yes | Yes | Yes (shared) | 2 / 0 / 2 |
| `tool-timezone-converter` | Yes | Yes | Yes (shared) | 2 / 0 / 0 |
| `tool-urlshortener` | Yes | Yes | Yes (shared) | 9 / 2 / 28 |
| `tool-watermark-remover` | Yes | Yes | Yes (shared) | 20 / 0 / 41 |
| `tools-hub` | Yes | Yes | Yes (shared) | 2 / 0 / 0 |
| `acklet-portal` | Yes | Yes | Yes (shared) | 28 / 13 / 189 |

## Original Root Causes Fixed Across the Platform

1. **Tool bodies lacked translation keys (only navbar/shell translated):** Fixed via `scripts/i18n-extract.mjs`, `scripts/i18n-extract-ts.mjs`, and `scripts/i18n-extract-configs.mjs` — affected all tool apps (`tool-audio-converter`, `tool-audio-trimmer`, `tool-background-remover`, `tool-barcode-generator`, `tool-color-studio`, `tool-datalens`, `tool-device-studio`, `tool-file-converter`, `tool-image-compressor`, `tool-online-clipboard`, `tool-passport-photo`, `tool-pdf`, `tool-photo-metadata`, `tool-qr-generator`, `tool-temp-email`, `tool-timezone-converter`, `tool-urlshortener`, `tool-watermark-remover`), `tools-hub`, `acklet-portal`, `packages/audio`, `packages/tool-registry`, `packages/tool-shell`.
2. **Split/legacy language state & DOM-walking translation risk:** Unified under one `LanguageService` in `client/packages/shared/src/i18n/language.service.ts` delegating via `provideAckletI18n()` in all 20 app bootstraps (`client/apps/*/src/main.ts`, `client/src/main.ts`, `client/src/app/app.config.ts`).
3. **Pre-render English flash / non-reactive `document.title`:** Added `provideAppInitializer(() => inject(LanguageService).init())` + lazy `Injector`-based `AckletTitleStrategy` + reactive `ToolLayoutComponent`/`TsShellComponent` title sync effects — affected all apps and portal routes.
4. **Navbar language dropdown clutter & inconsistent placement:** Removed `<ts-language-switcher>` from all navbars and moved the single Language picker into the More menu (`ts-secondary-drawer.component.ts` and `portal-more-menu.ts`), filtered to approved locales only — affected `tool-shell`, `tools-hub`, `acklet-portal`, and all 18 tool apps.
5. **Hardcoded config/manifest/operation/route/dropdown/toast strings in TypeScript:** Converted `TOOLS_CONFIG`, `OPERATIONS_CONFIG`, `TOOL_REGISTRY` manifests, route `title`s, dropdown option arrays, preset hero configs, and toasts/errors to keys — affected `packages/shared`, `packages/tool-registry`, `tool-shell`, portal, and all tool apps.
6. **Timezone city & zone labels hardcoded in English (`Kolkata`, `IST`, etc.):** Moved city names to `timezone.cities.*` keys and zone abbreviations/glossary terms into `docs/glossary.md` — affected `tool-timezone-converter`.
7. **Per-tool CSS `font-family` overrides breaking Devanagari/non-Latin scripts:** Removed non-monospace overrides (`--jl-font-ui`, `Inter`, etc.) and centralized script typography under `client/packages/shared/src/i18n/script-fonts.css` driven by `html[lang]` / `html[data-script]` — affected `tool-datalens`, `tool-barcode-generator`, `tool-color-studio`, `tool-device-studio`, `tool-qr-generator`, `tool-temp-email`, `tool-photo-metadata`, `acklet-portal`.
8. **Unapproved partial machine translations exposed in runtime menu:** Separated approved locales (`en`, `hi`) in `client/public/assets/i18n/` from unapproved draft locales (`locales/draft/*.json` and `client/public/assets/i18n/draft/*.json`), hiding unapproved locales from `LanguageService.visibleLanguages()` — affected `packages/shared`, `tool-shell`, `acklet-portal`.
