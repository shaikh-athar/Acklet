---
title: "Runtime Key-Based i18n System & Translator Guide"
type: module # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-16
last_updated: 2026-12-16
owner: "platform-engineering"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[02-features/temp-email/README]]"
  - "[[05-changelog/CHANGELOG]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - acklet
  - i18n
  - localization
  - rtl
  - tool-shell
---

# Runtime Key-Based i18n System & Translator Guide

## 1. Basic Information
- **Summary:** Runtime key-based localization system powering `@acklet/tool-shell` (topbar, utility bar, profile menu, Bento drawer, sidebar, command palette, `HubHomeComponent`, Explore drawer, Cloud/Clipboard pickers, Feedback journey, tool-suite headers/tabs/panels, footer), `@acklet/tool-registry` metadata helpers (`resolveToolName`, `resolveToolText`, `resolveToolArray`, `resolveCategory`), and Acklet tools (`tool-temp-email`, `tool-online-clipboard`, `tool-timezone-converter`, `tool-device-studio`, `tool-file-converter`, `tool-image-compressor`, `tool-qr-generator`) across **26 languages** (`en`, `es`, `fr`, `de`, `it`, `pt`, `ja`, `ru`, `ko`, `zh-CN`, `zh-TW`, `ar`, `bg`, `ca`, `nl`, `el`, `hi`, `id`, `ms`, `pl`, `sv`, `th`, `tr`, `uk`, `vi`, `sw`; **1,946 leaf keys** in `en.json`) without resetting active tool state or translating user-generated content.
- **Canonical Source of Truth:** `client/public/assets/i18n/en.json` — `client/packages/tool-shell/src/i18n/en.ts` re-exports `en.json` directly so the bundled fallback and runtime English dictionary never diverge.
- **Core Files:**
  - Config: `client/packages/tool-shell/src/i18n/languages.config.ts`
  - Service: `client/packages/tool-shell/src/services/tool-i18n.service.ts` (`ToolI18nService`)
  - Dictionaries: `client/public/assets/i18n/<locale>.json` (26 files)
  - Checker & CI Gate: `scripts/check-i18n.mjs` (`npm run check:i18n` & `scripts/verify.mjs` Level A)

## 2. How It Works
- **Runtime Switching Without Reload:** Calling `ToolI18nService.setLocale(code)` fetches `/assets/i18n/<code>.json` on demand (cached in a signal map), updates `locale`, sets `<html lang="<code>" dir="ltr|rtl">`, persists the choice in `localStorage` (`acklet_locale_v1`), and leaves all component/service signals untouched (active mailbox, countdown timer, inbox messages, search query, filter, open menu, and feedback draft remain intact).
- **Safe Fallback Chain:** `t()`, `getArray()`, and `plural()` resolve keys against the active locale dictionary and fall back to English (`en.json`). In development mode (`isDevMode()`), a missing key logs one console warning per `locale:key`; in production mode, warnings are suppressed.
- **Intl Formatting:** Dates (`Intl.DateTimeFormat`), numbers (`Intl.NumberFormat`), relative timestamps (`Intl.RelativeTimeFormat`), and pluralized labels (`Intl.PluralRules` via `i18n.plural(count, keyPrefix)`) format natively per locale (`intlLocale`).
- **Direction & Layout Safety:** Arabic (`ar`) sets `dir="rtl"` and mirrors directional UI (popovers, floating toasts, search field inline padding, back arrows) via logical CSS and `:host-context([dir='rtl'])` rules while keeping LTR layout intact for the other 25 locales. User-generated content (email addresses, sender names, subjects, bodies, OTP codes) is rendered with `dir="ltr"` where appropriate and is never translated.

## 3. How to Add a Key
1. Add the key in `client/public/assets/i18n/en.json` under the matching namespace (`shell.*`, `aboutPanel.*`, or `<toolName>.*`).
   - For counts requiring pluralization, add `<keyPrefix>_one` and `<keyPrefix>_other` with `{{count}}` (optionally `_zero`, `_two`, `_few`, `_many` across all locales if needed for exact parity).
2. Add the same key (keeping identical `{{placeholder}}` names) to every other `<locale>.json` file in `client/public/assets/i18n/`.
3. Reference the key in templates/code via `i18n.t('your.key', { ... })`, `i18n.plural(count, 'your.keyPrefix')`, or `i18n.getArray('your.arrayKey')`.
4. Run `node scripts/check-i18n.mjs` to confirm zero missing keys, zero extra keys, matching placeholders, and zero unused-key warnings.

## 4. How to Add a Language
1. Copy `client/public/assets/i18n/en.json` to `client/public/assets/i18n/<code>.json` and translate all values while leaving keys and `{{...}}` tokens unchanged.
2. Add one entry to `SUPPORTED_LANGUAGES` in `client/packages/tool-shell/src/i18n/languages.config.ts` (`code`, `nativeLabel`, `englishLabel`, `dir`, `intlLocale`) and include `code` in `SupportedLocale`.
3. Update `resolveSupportedLanguage()` if regional fallback mapping is needed (e.g. `zh-CN` vs `zh-TW`), and update test assertions in `client/apps/tool-temp-email/src/temp-email-i18n-share.spec.ts`.
4. Run `node scripts/check-i18n.mjs` and the unit test suite.

## 5. How the Translator Checker Works (`scripts/check-i18n.mjs`)
- Registered in `client/package.json` (`"check:i18n": "node ../scripts/check-i18n.mjs"`) and `scripts/verify.mjs` (Level A frontend checks).
- Validation rules:
  1. **Missing keys (Fail):** Fails exit 1 if any locale in `languages.config.ts` lacks a JSON file or is missing any leaf key / array item present in `en.json`.
  2. **Extra keys (Fail):** Fails exit 1 if any locale has keys not defined in `en.json` or an unregistered JSON file exists.
  3. **Placeholder parity (Fail):** Fails exit 1 if extracted `{{...}}` placeholder tokens differ from `en.json` for any key.
  4. **Unused keys (Warn):** Scans `.ts`/`.html` files under `client/` (including `i18n.plural(...)` prefixes and dynamic template prefixes) and emits warnings for `en.json` keys unused in code (`--strict-unused` turns warnings into errors).

## 6. Translator Guide (Edit Only JSON Files)
- **Only edit files inside `client/public/assets/i18n/*.json`.** Never edit `.ts`, `.html`, or `.css` files when adding or updating translations.
- Keep all JSON object keys (left side of `:`) in English exactly as in `en.json`.
- **Do not translate or alter text inside `{{...}}`** (for example `{{duration}}`, `{{count}}`, `{{name}}`, `{{sender}}`, `{{subject}}`). You may reorder where `{{...}}` appears inside a translated sentence to match target grammar.
- Keep strings concise so compact controls (buttons, filter pills, 360px mobile headers) fit comfortably without clipping.
- Before finishing, run `node scripts/check-i18n.mjs` from the repo root (or `npm run check:i18n` inside `client/`) to verify JSON syntax, key parity, and placeholder safety.

## 7. Goals
- Allow any translator or engineer to add/update locales via JSON edits alone with automated CI parity verification.

## 8. Future Plans
- Wire any newly built Acklet standalone tools into `en.json` (`tools.<slug>`, `<toolNamespace>.*`) and `ToolI18nService` as part of standard tool scaffolding, enforced via `scripts/check-i18n.mjs --strict-unused`.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-16 | **Full-Platform Runtime i18n Across 26 Locales (1,946 Keys):** expanded `en.json` and all 25 translated locale JSONs across sidebar, `HubHomeComponent`, topbar/drawer, shared shell primitives, `tool-registry` manifest metadata (`resolveToolName`/`resolveToolText`/`resolveToolArray`/`resolveCategory`), `tool-online-clipboard`, `tool-timezone-converter`, `tool-temp-email`, and sibling tool surfaces; added numeric `(value, unit)` overload on `ToolI18nService.formatRelativeTime`, guarded `ToolThemeService` `window.matchMedia` for `jsdom`, added cross-app Vitest i18n suites, and verified 0 missing/extra/unused/placeholder errors via `check-i18n.mjs --strict-unused` | Eliminate partial translation where sidebar, hub, clipboard, and timezone converter remained in English when switching languages | `client/public/assets/i18n/*.json` (26 files), `client/packages/tool-shell/src/**`, `client/apps/{tool-temp-email,tool-online-clipboard,tool-timezone-converter,tool-device-studio,tool-file-converter,tool-image-compressor,tool-qr-generator}/**`, `docs/` | Revert `client/public/assets/i18n/*.json` and `ToolI18nService` wiring in `@acklet/tool-shell` and affected `client/apps/tool-*` packages |
| 2026-12-16 | Created i18n module doc, documented `en.json` single source of truth via `resolveJsonModule` re-export, `Intl.PluralRules` support, `scripts/check-i18n.mjs`, translator guide, remaining shell chrome keys, and RTL/layout hardening | Standardize key-based i18n maintenance and CI parity verification across all 26 supported languages | `docs/03-modules/i18n-system.md`, `client/packages/tool-shell/src/i18n/en.ts`, `client/tsconfig.json`, `scripts/check-i18n.mjs`, `scripts/verify.mjs`, `client/package.json` | Delete `docs/03-modules/i18n-system.md` & `scripts/check-i18n.mjs`, revert `verify.mjs`/`package.json` hooks, and restore prior `en.ts` |
