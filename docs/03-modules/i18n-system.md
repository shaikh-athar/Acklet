---
title: "Translate (Runtime Key-Based i18n System & Translator Guide)"
type: module
status: done
created: 2026-12-16
last_updated: 2026-12-16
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
- **Who uses it:** All tool users on `tools.acklet.com` (via More drawer -> Languages), shared shell modules (`@acklet/tool-shell`), manifest metadata (`@acklet/tool-registry`), and localized tools (`tool-temp-email`, `tool-online-clipboard`, `tool-timezone-converter`, `tool-pdf`, `tool-audio-trimmer`, `tool-audio-converter`, `tool-image-compressor`, `tool-file-converter`, `tool-urlshortener`, `tool-device-studio`, `tool-qr-generator`).
- **Status:** **Done** — **1,988 leaf keys** (`1,628` top-level keys) across **26 JSON locale files** with automated CI parity checks (`scripts/check-i18n.mjs`).

## 2. How It Works (User Journey)
1. **Startup Hydration:** `ToolI18nService` initializes `loadedDictionaries` with bundled English (`EN_TRANSLATIONS`, re-exporting `client/public/assets/i18n/en.json`), reads `localStorage['acklet.tool.locale.v1']`, applies `<html lang dir>` immediately via `applyDocumentAttributes()`, and calls `setLocale(code, false)` if non-English.
2. **In-Place Language Switch:** User opens More drawer -> **Languages** (`TsSecondaryDrawerComponent`, 2-column scrollable radiogroup) and selects a language.
3. **Lazy Fetch & Signal Update:** `setLocale()` deduplicates in-flight requests (`inFlightLoads`), fetches `/assets/i18n/<code>.json`, updates `loadedDictionaries`, updates `locale`, updates `<html lang dir>`, and persists `acklet.tool.locale.v1`. Active tool state (files, timers, drafts, suggestions, dismissals) stays intact.
4. **Formatting & Direction:** `t()`, `plural()` (`Intl.PluralRules`), `getArray()`, `formatNumber()`, `formatDate()`, `formatDateTime()`, `formatRelativeTime()`, and manifest helpers (`resolveToolName`, `resolveToolText`, `resolveToolArray`, `resolveCategory`) recompute reactively. Arabic (`ar`) sets `dir="rtl"`.

## 3. Architecture Flowchart

```mermaid
flowchart TD
  Init["ToolI18nService constructor"] --> Storage["Read localStorage acklet.tool.locale.v1"]
  Storage --> Fetch["Lazy fetch /assets/i18n/code.json"]
  Drawer["More -> Languages Panel"] -->|"selectLocale(code)"| Fetch
  Fetch -->|"OK"| Dict["loadedDictionaries[code]"]
  Fetch -->|"Error fallback"| EnDict["EN_TRANSLATIONS (en.json)"]
  Dict --> Lookup["t() / plural() / getArray()"]
  Lookup -->|"Missing key"| EnDict
  Lookup -->|"Missing + isDevMode()"| Warn["Console warn once per locale:key"]
  Dict --> Attrs["Set html lang + dir (rtl for ar, ltr otherwise)"]
```

## 4. Data Model & Supported Locales

### 4.1 Core Types (`client/packages/tool-shell/src/i18n/languages.config.ts`)
- `LanguageOption`: `{ code: SupportedLocale; name: string; nativeName: string; dir: 'ltr' | 'rtl'; intlLocale: string }`
- `DEFAULT_LOCALE = 'en'`, `LOCALE_STORAGE_KEY = 'acklet.tool.locale.v1'`
- **7 Namespaces in `en.json`:** `shell`, `aboutPanel`, `tempEmail`, `clipboard`, `timezone`, `tools`, `suggestions`.

### 4.2 Supported Locales (26 Active Files)
All 26 files pass `node scripts/check-i18n.mjs` with `1,988` leaf keys and matching `{{placeholders}}`.

| Code | Name | Native Name | Dir | `intlLocale` | Status |
|---|---|---|---|---|---|
| `en` | English | English | `ltr` | `en-US` | Canonical source (`en.json`) |
| `es` | Spanish | Español | `ltr` | `es-ES` | Native (all namespaces incl. `suggestions`) |
| `fr` | French | Français | `ltr` | `fr-FR` | Native (all namespaces incl. `suggestions`) |
| `de` | German | Deutsch | `ltr` | `de-DE` | Native (all namespaces incl. `suggestions`) |
| `ar` | Arabic | العربية | `rtl` | `ar-SA` | Native + RTL (all namespaces incl. `suggestions`) |
| `it` | Italian | Italiano | `ltr` | `it-IT` | Native core/tools; `suggestions.*` English parity |
| `pt` | Portuguese | Português | `ltr` | `pt-PT` | Native core/tools; `suggestions.*` English parity |
| `ja` | Japanese | 日本語 | `ltr` | `ja-JP` | Native core/tools; `suggestions.*` English parity |
| `ru` | Russian | Русский | `ltr` | `ru-RU` | Native core/tools; `suggestions.*` English parity |
| `ko` | Korean | 한국어 | `ltr` | `ko-KR` | Native core/tools; `suggestions.*` English parity |
| `zh-CN` | Chinese (Simplified) | 中文 (简体) | `ltr` | `zh-CN` | Native core/tools; `suggestions.*` English parity |
| `zh-TW` | Chinese (Traditional) | 中文 (繁體) | `ltr` | `zh-TW` | Native core/tools; `suggestions.*` English parity |
| `bg` | Bulgarian | Български | `ltr` | `bg-BG` | Native core/tools; `suggestions.*` English parity |
| `ca` | Catalan | Català | `ltr` | `ca-ES` | Native core/tools; `suggestions.*` English parity |
| `nl` | Dutch | Nederlands | `ltr` | `nl-NL` | Native core/tools; `suggestions.*` English parity |
| `el` | Greek | Ελληνικά | `ltr` | `el-GR` | Native core/tools; `suggestions.*` English parity |
| `hi` | Hindi | हिन्दी | `ltr` | `hi-IN` | Native core/tools; `suggestions.*` English parity |
| `id` | Indonesian | Bahasa Indonesia | `ltr` | `id-ID` | Native core/tools; `suggestions.*` English parity |
| `ms` | Malay | Bahasa Melayu | `ltr` | `ms-MY` | Native core/tools; `suggestions.*` English parity |
| `pl` | Polish | Polski | `ltr` | `pl-PL` | Native core/tools; `suggestions.*` English parity |
| `sv` | Swedish | Svenska | `ltr` | `sv-SE` | Native core/tools; `suggestions.*` English parity |
| `th` | Thai | ภาษาไทย | `ltr` | `th-TH` | Native core/tools; `suggestions.*` English parity |
| `tr` | Turkish | Türkçe | `ltr` | `tr-TR` | Native core/tools; `suggestions.*` English parity |
| `uk` | Ukrainian | Українська | `ltr` | `uk-UA` | Native core/tools; `suggestions.*` English parity |
| `vi` | Vietnamese | Tiếng Việt | `ltr` | `vi-VN` | Native core/tools; `suggestions.*` English parity |
| `sw` | Swahili | Kiswahili | `ltr` | `sw-KE` | Native core/tools; `suggestions.*` English parity |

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
- `client/packages/tool-shell/src/i18n/languages.config.ts` (`SUPPORTED_LANGUAGES`, `LOCALE_STORAGE_KEY`).
- `client/packages/tool-shell/src/i18n/en.ts` (re-exports `en.json`).
- `client/public/assets/i18n/*.json` (26 runtime locale files).

## 8. Tests
- `client/packages/tool-shell/src/services/tool-i18n-platform.spec.ts` — category/tool/hub localization, `ar` RTL attributes, `localStorage` persistence.
- `client/apps/tool-temp-email/src/temp-email-i18n-share.spec.ts` — 26-locale parity, `check-i18n.mjs` failure check, dev vs prod warning, `Intl.PluralRules`/date/time, state preservation, RTL.
- `client/apps/tool-online-clipboard/src/clipboard-i18n.spec.ts` — `Intl.RelativeTimeFormat`, RTL, UGC non-translation.
- `client/apps/tool-timezone-converter/src/timezone-i18n.spec.ts` — `ar-SA` `Intl.DateTimeFormat`, input state preservation.
- `client/packages/tool-shell/src/components/suggestions/ts-next-step-suggestions.component.spec.ts` — live language switch preserving suggestion row and dismissed state.

## 9. Known Limits and Open Items
- The 21 non-English files outside `en`, `es`, `fr`, `de`, `ar` currently hold English parity strings for the newly added `suggestions.*` and `shell.settings.smartSuggestions*` keys awaiting native translation.
- `ToolAuthService` notice strings (`tool-auth.service.ts`) are not yet keyed in `en.json`.

## 10. Change History

| date | change | reason | files affected | how to revert |
|---|---|---|---|---|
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
