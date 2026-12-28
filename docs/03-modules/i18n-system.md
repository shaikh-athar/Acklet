---
title: "Translate (Runtime Key-Based i18n System & Translator Guide)"
type: module
status: done
created: 2026-12-16
last_updated: 2026-12-22
owner: "platform-engineering"
related:
  - "[[00-index/features-map]]"
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/share]]"
  - "[[03-modules/feedback-system]]"
  - "[[03-modules/smart-next-step-suggestions]]"
  - "[[02-features/temp-email/README]]"
  - "[[05-changelog/CHANGELOG]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - acklet
  - i18n
  - translate
  - localization
  - rtl
  - tool-shell
---

# Translate (Runtime Key-Based i18n System & Translator Guide)

## 1. Overview
- **Purpose:** Provide instant runtime interface localization across 26 languages without page reloads, state loss, or translation of user-generated content (UGC).
- **Who uses it:** All tool users on `tools.acklet.com` and standalone portals/tools (`@acklet/tool-shell`, Portal `Navbar` and workspace `ShellLayout`, `tools-hub`, and all tool apps via `provideAckletI18n()`).
- **Status:** **In Progress (Phase 1 Standardized: Script Fonts + More-Menu Language Selector + Template Guard; Phase 2 Tool #1 `image-compressor` & Tool #2 `image-converter` Complete)** — `@jsverse/transloco` (`8.4.1`) + shared `LanguageService` (`acklet-lang` storage) + on-demand `AckletTranslocoLoader` + per-script `html[lang]` font stacks (`Noto Sans Devanagari` + `line-height >= 1.5` for Hindi, plus `ar`/`ja`/`ko`/`zh-CN`/`zh-TW`/`th`) in `tokens.css` & Portal `styles.css`. Language switching lives inside the More grid menu across all tool apps (`TsSecondaryDrawerComponent`) and Portal/Workspace (`PortalMoreMenuComponent`), removed from every navbar. Both `check-i18n.mjs` and the template hardcoded-string CI guard (`scripts/check-template-i18n.mjs`) run in `verify.mjs`. Phase 2 string extraction is complete for `tool-image-compressor` and `image-converter` inside `tool-file-converter`. Previous DOM-walking translator removed and unreviewed NLLB MT artifacts archived under `client/i18n-drafts/` (`reviewed: false`).

## 2. How It Works (User Journey)
1. **Startup Hydration (`provideAckletI18n`):** Each app registers `provideAckletI18n()` (`provideTransloco`, `AckletMissingHandler`, and `provideAppInitializer(() => inject(LanguageService).init())`). Before rendering, `LanguageService.init()` reads `localStorage['acklet-lang']` (migrating legacy `acklet.tool.locale.v1` when present), applies `<html lang dir>`, preloads matching `@angular/common/locales/*` data via `ensureAngularLocaleData()`, and fetches only the active `/assets/i18n/<lang>.json` file on demand via `AckletTranslocoLoader`.
2. **In-Place More-Menu Language Switch:** Users open the More (`layout-grid`) menu on the right side of any navbar (`TsSecondaryDrawerComponent` on tools/hub, `PortalMoreMenuComponent` on Portal `Navbar` and Workspace `ShellLayout`) and pick **Languages**. Calling `LanguageService.setLanguage(code)` loads only that locale JSON if not cached, emits `localeChanges$`, updates the reactive `locale` signal, updates `<html lang dir>`, syncs `acklet-lang` across tabs via `storage` events, and switches script typography automatically via `html[lang="..."]`. `ToolI18nService` delegates cleanly to `LanguageService` when injected alongside it.
3. **Formatting, Meta & Direction:** `LanguageService.translate()`, `plural()`, `getArray()`, and `applyDocumentMeta()` resolve keys with English fallback (`EN_TRANSLATIONS` / `en.json`), dev-only missing-key warnings (`AckletMissingHandler`), and locale formatting via registered Angular locale data for `DatePipe`/`DecimalPipe`. Arabic (`ar`) sets `dir="rtl"`.

## 3. Architecture Flowchart

```mermaid
flowchart TD
  Boot["App Boot (provideAckletI18n)"] --> Init["LanguageService.init()"]
  Init --> Storage["Read localStorage acklet-lang (migrate acklet.tool.locale.v1)"]
  Storage --> LocaleData["ensureAngularLocaleData(code) for DatePipe/DecimalPipe"]
  Storage --> Loader["AckletTranslocoLoader -> /assets/i18n/code.json"]
  Switcher["Navbar <ts-language-switcher>"] -->|"setLanguage(code)"| Loader
  Loader -->|"OK"| Transloco["TranslocoService + LanguageService"]
  Loader -->|"Error / missing key"| EnDict["EN_TRANSLATIONS (en.json fallback)"]
  Transloco --> Consumers["ToolI18nService delegate / Transloco pipes / applyDocumentMeta()"]
  Transloco --> Attrs["Set html lang + dir (rtl for ar, ltr otherwise)"]
```

## 4. Data Model & Supported Locales

### 4.1 Core Types (`client/packages/tool-shell/src/i18n/languages.config.ts`)
- `LanguageOption`: `{ code: SupportedLocale; name: string; nativeName: string; dir: 'ltr' | 'rtl'; intlLocale: string }`
- `DEFAULT_LOCALE = 'en'`, `LOCALE_STORAGE_KEY = 'acklet.tool.locale.v1'`
- **11 Namespaces in `en.json`:** `shell`, `aboutPanel`, `common`, `operations`, `image-compressor`, `image-converter`, `file-converter`, `tempEmail`, `clipboard`, `timezone`, `tools`, `suggestions`.

### 4.2 Supported Locales (7 Approved Active, 19 Ungenerated/Hidden)
All 7 approved files pass `node scripts/check-i18n.mjs` with `10,852` string leaf entries (`10,861` flattened keys) and matching `{{placeholders}}`.

| Code | Name | Native Name | Dir | `intlLocale` | Status |
|---|---|---|---|---|---|
| `en` | English | English | `ltr` | `en-US` | Approved (`approved: true`) — Canonical source (`en.json`) |
| `es` | Spanish | Español | `ltr` | `es-ES` | Approved (`approved: true`) — Batch 1 cleaned NLLB + 167-route verified |
| `fr` | French | Français | `ltr` | `fr-FR` | Approved (`approved: true`) — Batch 1 cleaned NLLB + 167-route verified |
| `de` | German | Deutsch | `ltr` | `de-DE` | Approved (`approved: true`) — Batch 1 cleaned NLLB + 167-route verified |
| `it` | Italian | Italiano | `ltr` | `it-IT` | Approved (`approved: true`) — Batch 1 cleaned NLLB + 167-route verified |
| `pt` | Portuguese | Português | `ltr` | `pt-PT` | Approved (`approved: true`) — Batch 1 cleaned NLLB + 167-route verified |
| `hi` | Hindi | हिन्दी | `ltr` | `hi-IN` | Approved (`approved: true`) — 167-route verified |
| `ja`, `ru`, `ko`, `zh-CN`, `zh-TW`, `ar`, `bg`, `ca`, `nl`, `el`, `id`, `ms`, `pl`, `sv`, `th`, `tr`, `uk`, `vi`, `sw` | Remaining 19 locales | — | `ltr` / `rtl` (`ar`) | — | Hidden (`approved: false`) — Ungenerated (Batches 2–4 pending) |

## 5. Rules and Edge Cases
- **Locale Resolution (`resolveSupportedLanguage`):** Normalizes `_` to `-`; maps `zh-hk`, `zh-mo`, or `*hant*` to `zh-TW`, and `zh`, `zh-sg`, or `*hans*` to `zh-CN`; falls back by base subtag and then `en`.
- **Fallback & Dev Warnings:** Missing keys or failed runtime fetches silently fall back to `en.json` (or raw key string if absent in `en.json`). Console warnings emit once per `locale:key` only when `isDevMode()` is true.
- **RTL & UGC:** Only `ar` sets `dir="rtl"`, mirroring popovers, floating toasts, search padding, and suggestion rows via logical CSS and `:host-context([dir='rtl'])`. User-supplied content (emails, OTPs, clipboard text, filenames) keeps `dir="ltr"` where needed and is never translated.
- **Offline / Guest:** Works without login; `acklet.tool.locale.v1` lives in `localStorage`.

## 6. How to Add Keys, Languages & Validate

### 6.1 How to Add a Key
1. Add the key to `client/public/assets/i18n/en.json` under the appropriate namespace (`shell.*`, `aboutPanel.*`, `suggestions.*`, `tools.*`, or tool namespace). For plurals, add `<keyPrefix>_one` and `<keyPrefix>_other` with `{{count}}`.
2. Add the same key and identical `{{placeholders}}` to all 25 sibling JSON files under `client/public/assets/i18n/`.
3. Reference it via `i18n.t(...)`, `i18n.plural(...)`, or `i18n.getArray(...)`.
4. Run `node scripts/check-i18n.mjs` to confirm zero missing/extra/placeholder/unused issues.

### 6.2 How to Add a Language
1. Create `client/public/assets/i18n/<code>.json` matching `en.json` structure.
2. Add `code` to `SupportedLocale` and `{ code, name, nativeName, dir, intlLocale }` to `SUPPORTED_LANGUAGES` in `client/packages/tool-shell/src/i18n/languages.config.ts`.
3. Update `resolveSupportedLanguage()` if regional aliases are needed and update `expectedCodes` in `client/apps/tool-temp-email/src/temp-email-i18n-share.spec.ts`.
4. Run `node scripts/check-i18n.mjs` and the unit tests.

### 6.3 How `scripts/check-i18n.mjs` Works
Wired into `client/package.json` (`npm run check:i18n`) and `scripts/verify.mjs` Level A:
1. Fails if any configured locale lacks `<code >.json` or an unregistered `.json` file exists.
2. Fails if any locale is missing keys from `en.json` or defines extra keys.
3. Fails if `{{placeholder}}` token sets differ between `en.json` and any locale.
4. Scans `.ts`/`.html` files under `client/` (excluding `*.spec.ts` and `i18n/en.ts`, recognizing `plural()` and template prefixes) and warns on unused keys (fails with `--strict-unused`).

### 6.4 Translator Guide (Edit Only JSON Files)
- **Only edit JSON files inside `client/public/assets/i18n/*.json`.** Never edit `.ts`, `.html`, or `.css` files when translating.
- Keep all JSON keys (left of `:`) identical to `en.json`.
- **Never translate or alter text inside `{{...}}`** (such as `{{count}}`, `{{sizeMb}}`, `{{pages}}`, `{{name}}`). Reorder tokens within the sentence as grammar requires.
- Keep UI labels concise so 360px mobile chips and headers fit without clipping.
- Run `node scripts/check-i18n.mjs` from repo root (or `npm run check:i18n` in `client/`) before committing.

## 7. Configuration
- `client/packages/tool-shell/src/i18n/languages.config.ts` (`SUPPORTED_LANGUAGES`, `LANG_STORAGE_KEY = 'acklet-lang'`, legacy `LOCALE_STORAGE_KEY = 'acklet.tool.locale.v1'`).
- `client/packages/tool-shell/src/i18n/transloco-loader.ts` (`AckletTranslocoLoader`, `AckletMissingHandler`, `provideAckletI18n`).
- `client/packages/tool-shell/src/i18n/locale-data-loader.ts` (`ensureAngularLocaleData`).
- `client/packages/tool-shell/src/services/language.service.ts` (`LanguageService`) & `tool-i18n.service.ts` (`ToolI18nService` delegation).
- `client/packages/tool-shell/src/components/topbar/ts-secondary-drawer.component.ts` & `client/src/app/shared/components/more-menu/portal-more-menu.ts` (More menu language selector across tools, hub, portal, and workspace).
- `client/packages/tool-shell/src/styles/tokens.css` & `client/src/styles.css` (per-script `html[lang]` font stacks and Devanagari `line-height >= 1.5`).
- `scripts/check-template-i18n.mjs` & `scripts/i18n-template-baseline.json` (CI hardcoded template string guard).
- `client/packages/tool-shell/src/i18n/en.ts` (re-exports `en.json`).
- `client/public/assets/i18n/*.json` (26 runtime locale files).
- `client/package.json` (`"prebuild": "node ../scripts/check-i18n.mjs --warn-only"`, `"check:i18n-templates"`).

## 8. Tests
- `client/packages/tool-shell/src/services/language.service.spec.ts` — English default, `acklet-lang` persistence + `acklet.tool.locale.v1` migration, `localeChanges$`, `<html lang dir>`, English fallback, `applyDocumentMeta`.
- `client/packages/tool-shell/src/components/topbar/ts-language-switcher.component.spec.ts` — navbar `<ts-language-switcher>` open, selection, language update, Escape close.
- `client/packages/tool-shell/src/services/tool-i18n-platform.spec.ts` — category/tool/hub localization, `ar` RTL attributes, `localStorage` persistence.
- `client/apps/tool-temp-email/src/temp-email-i18n-share.spec.ts` — 26-locale parity, `check-i18n.mjs` failure check, dev vs prod warning, `Intl.PluralRules`/date/time, state preservation, RTL.
- `client/apps/tool-online-clipboard/src/clipboard-i18n.spec.ts` — `Intl.RelativeTimeFormat`, RTL, UGC non-translation.
- `client/apps/tool-timezone-converter/src/timezone-i18n.spec.ts` — `ar-SA` `Intl.DateTimeFormat`, input state preservation.
- `client/packages/tool-shell/src/components/suggestions/ts-next-step-suggestions.component.spec.ts` — live language switch preserving suggestion row and dismissed state.
- `client/apps/tool-image-compressor/src/image-compressor-i18n.spec.ts` — EN/HI completeness across `common.*`, `operations.image-compressor.*`, and `image-compressor.*`; reactive Hindi `<html lang="hi">`, `document.title`, operation SEO (`resolveOperationSeo`), plurals, byte units, and automated zero-hardcoded-template scan.
- `client/apps/tool-file-converter/src/image-converter-i18n.spec.ts` — EN/HI completeness across `image-converter.*`, `operations.image-converter.*` (14 ops), and `file-converter.meta.*`; Hindi service validation/analyzer/warning/registry localization and automated zero-hardcoded-template scan across Image Converter V1/V2/Preview/Dropzone templates.

## 9. Known Limits and Open Items
- The 21 non-English files outside `en`, `es`, `fr`, `de`, `ar` currently hold English parity strings for the newly added `suggestions.*` and `shell.settings.smartSuggestions*` keys awaiting native translation.
- `ToolAuthService` notice strings (`tool-auth.service.ts`) are not yet keyed in `en.json`.

## 10. Change History

| date | change | reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-22 | **Batch 1 i18n Promotion & 167-Route Verification (`es, fr, de, it, pt`):** Cleaned NLLB artifacts (decoded HTML entities, restored mangled `__ P*__` sentinels, removed hallucinations/framing colons, translated leftover English strings, enforced multiset placeholder parity), promoted `es, fr, de, it, pt` to `client/public/assets/i18n/<lang>.json` (synced to `locales/draft/` & `assets/i18n/draft/`), set `approved: true` in `languages.config.ts`, added `device-studio.ip.*` & `device-studio.speaker.*` keys + fixed `hi.json` `pts`, updated `i18n-config-parity.spec.ts`, `language.service.spec.ts`, and legacy `color-studio`/`device-studio` route/app specs, added universal barcode/crypto/exam tokens to `docs/glossary.md`, and verified `check-i18n.mjs`, `check-template-i18n.mjs`, `tsc`/`ngc`, 42/42 Vitest files (522/522 tests), and 14/14 Playwright `i18n-complete` + `i18n-smoke` across all 7 approved locales (`1,169` route checks, `151,056` elements, `0` failures) | Batch 1 (`es, fr, de, it, pt`) rollout & full platform verification alongside `en` and `hi` | `client/public/assets/i18n/{en,hi,es,fr,de,it,pt}.json`, `client/packages/shared/src/i18n/{languages.config.ts,i18n-config-parity.spec.ts,language.service.spec.ts,script-fonts.css}`, `client/apps/tool-{color,device}-studio/**`, `e2e/{i18n-complete,i18n-smoke}.spec.ts`, `docs/{glossary,i18n-status,i18n-remaining,03-modules/i18n-system,05-changelog/CHANGELOG}.md` | Revert `approved: true` for `es, fr, de, it, pt` in `languages.config.ts`, remove promoted JSONs, and revert spec/doc edits |
| 2026-12-21 | Fixed `--ts-font-active` inheritance in `ToolThemeProviderService` (removing `'Manrope'`/`'Nunito'` manifest overrides so `html[lang]` script fonts apply inside `.ts-root`), completed `image-compressor` TS display config keys (`developerPresets`, `tool.config.ts`), and bumped `.hero-subtitle` `line-height` to `1.55` | Browser QA caught inline `.ts-root` font tokens overriding `html[lang="hi"]` Devanagari font stack | `client/packages/tool-shell/src/{styles/tokens.css,services/tool-theme-provider.service.ts}`, `client/packages/tool-registry/src/manifests/{barcode,datalens}.manifest.ts`, `client/apps/tool-image-compressor/src/**`, `client/public/assets/i18n/*.json`, `docs/` | Restore fixed `'Scoutie Sans'` in `tool-theme-provider.service.ts` and revert `image-compressor` TS config key changes |
| 2026-12-21 | **Phase 1 Infrastructure Standardization:** confirmed shared `LanguageService` + on-demand `AckletTranslocoLoader`, added shared per-script font stacks (`Noto Sans Devanagari` + `line-height >= 1.5` for `html[lang="hi"]`) in `tokens.css` and Portal `styles.css`, removed breaking per-tool font overrides (`tool-barcode-generator`, `tool-datalens`, `tool-qr-generator`, `tool-urlshortener`), removed navbar `<ts-language-switcher>` across `TsHeaderUtilityBarComponent`, Portal `NavbarComponent`, and Workspace `ShellLayoutComponent` in favor of the More grid menu (`TsSecondaryDrawerComponent` + new `PortalMoreMenuComponent`), and added CI template hardcoded-string guard (`scripts/check-template-i18n.mjs`, `scripts/i18n-template-baseline.json`, `check-template-i18n.spec.ts`) wired into `verify.mjs` Level A | Phase 1 infrastructure standardization for platform-wide Angular i18n | `client/packages/tool-shell/src/**`, `client/src/{styles.css,app/shared/components/more-menu/*,app/shared/components/navbar/navbar.ts,app/layout/shell/shell.ts}`, `client/apps/{tool-barcode-generator,tool-datalens,tool-qr-generator,tool-urlshortener}/src/**`, `client/package.json`, `scripts/{check-template-i18n.mjs,i18n-template-baseline.json,verify.mjs}`, `docs/` | Revert font stack blocks in `tokens.css`/`styles.css`, restore `<ts-language-switcher>` in navbars, remove `portal-more-menu.*` and `scripts/check-template-i18n.mjs` |
| 2026-12-21 | Completed Phase 2 Tool #2 (`image-converter` in `tool-file-converter`) string extraction (`image-converter.*`, `operations.image-converter.*` across 14 ops, and `file-converter.meta.*` in `en.json` + full Hindi `hi.json`, 26-locale parity, `converter-i18n.util.ts` HTTP/JIT-free bridge, reactive SEO in `AppComponent` & `FileConverterComponent`, V1/V2/Preview/Dropzone/services localization, and `image-converter-i18n.spec.ts`) | Phase 2 per-tool i18n extraction & Hindi browser verification for Image Converter | `client/apps/tool-file-converter/src/**`, `client/public/assets/i18n/*.json`, `docs/` | Revert `tool-file-converter` i18n edits and remove `image-converter` / `operations.image-converter` / `file-converter.meta` keys from locale JSONs |
| 2026-12-21 | Completed Phase 2 Tool #1 (`tool-image-compressor`) string extraction (`common.*`, `operations.image-compressor.*`, `image-compressor.*` in `en.json` + full Hindi `hi.json`, 26-locale key parity, `compressor-i18n.util.ts` bridge keeping pure Vitest service specs HTTP/JIT-free, reactive SEO in `ToolI18nService.resolveOperationSeo` + `TsShellComponent`, `sr-only` H1 localization in `ts-shell.component.ts`, nested-paren plural detection in `check-i18n.mjs`, and `image-compressor-i18n.spec.ts`) | Phase 2 per-tool i18n extraction & Hindi browser verification for Image Compressor | `client/apps/tool-image-compressor/src/**`, `client/packages/tool-shell/src/services/tool-i18n.service.ts`, `client/packages/tool-shell/src/components/shell/ts-shell.component.ts`, `client/public/assets/i18n/*.json`, `scripts/check-i18n.mjs`, `docs/` | Revert `tool-image-compressor`, `tool-shell` operation-SEO/`sr-only` H1 edits, `check-i18n.mjs` regex, and remove `image-compressor`/`operations.image-compressor`/`common` keys from locale JSONs |
| 2026-12-21 | Added `@jsverse/transloco` (`8.4.1`), `LanguageService` (`acklet-lang`), `AckletTranslocoLoader`, `ensureAngularLocaleData`, `provideAckletI18n()`, navbar `<ts-language-switcher>`, `ToolI18nService` delegation, and `prebuild` `--warn-only` hook; removed DOM translator and archived MT drafts in `client/i18n-drafts/` | Phase 1 i18n infrastructure standardization before per-tool string extraction | `client/package.json`, `client/packages/tool-shell/src/**`, `client/src/**`, `client/apps/*/src/main.ts`, `scripts/check-i18n.mjs`, `docs/` | Uninstall `@jsverse/transloco`, revert `provideAckletI18n()` / `<ts-language-switcher>` / `LanguageService` edits, and remove `prebuild` script |
| 2026-12-16 | Updated leaf key count (`1,988`), corrected `localStorage` key (`acklet.tool.locale.v1`) and `LanguageOption` fields (`name`, `nativeName`), added 26-locale status table, Flowchart diagram, and `suggestions` namespace docs | Align doc with current `languages.config.ts`, `en.json`, and `check-i18n.mjs` | `docs/03-modules/i18n-system.md`, `docs/05-changelog/CHANGELOG.md` | Restore prior `docs/03-modules/i18n-system.md` from git history |
| 2026-12-16 | Synced `suggestions.*` and `shell.settings.*` keys across all 26 locales (`1,988` leaf keys) | Smart Next-Step Suggestions Phase 4 i18n | `client/public/assets/i18n/*.json`, `docs/03-modules/i18n-system.md` | Remove `suggestions` and suggestion settings keys from the 26 JSON files |
| 2026-12-16 | Full-Platform Runtime i18n & `check-i18n.mjs` standardization | Runtime localization across 26 locales | `client/public/assets/i18n/*.json`, `client/packages/tool-shell/src/**`, `scripts/check-i18n.mjs`, `docs/` | Revert `check-i18n.mjs` and `@acklet/tool-shell` i18n bindings |

**Previous behavior (superseded 2026-12-16):** Earlier revision of this doc reported `1,946` leaf keys, listed `acklet_locale_v1` instead of `acklet.tool.locale.v1`, and listed `nativeLabel`/`englishLabel` instead of `nativeName`/`name`.

## Related
- [[00-index/features-map]]
- [[00-index/modules-moc]]
- [[03-modules/share]]
- [[03-modules/feedback-system]]
- [[03-modules/smart-next-step-suggestions]]
- [[03-modules/tool-shell-and-registry]]
- [[02-features/temp-email/README]]
