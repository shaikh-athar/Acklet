# Remaining i18n Items

- **Last Verified:** 2026-12-22T10:34:00Z
- **Enabled & Verified (`26 / 26` locales):** `en`, `es`, `fr`, `de`, `it`, `pt`, `hi`, `ja`, `ko`, `zh-CN`, `zh-TW`, `ru`, `uk`, `ar`, `th`, `el`, `bg`, `nl`, `pl`, `sv`, `tr`, `vi`, `id`, `ms`, `ca`, `sw` — all `26` PASS `167/167` routes with **`0` failures** in `docs/i18n-reports/*.json` (`4,342` total routes, `560,708` elements) and smoke suites.

## Remaining Runtime Items Across All 26 Locales

**None (`0` runtime i18n failures; `0` missing draft locales).**

## Items Requiring Non-Code / Future Attention

1. **Native Speaker Phrasing Review (25 non-English locales):**
   - Priority review recommended for `sw`, `ca`, `ms`, `tr`, `vi`, `ar` (RTL), `th`, and `hi`, followed by `es`, `fr`, `de`, `it`, `pt`, `ja`, `ko`, `zh-CN`, `zh-TW`, `ru`, `uk`, `el`, `bg`, `nl`, `pl`, `sv`, `id` across `client/public/assets/i18n/<lang>.json` and `locales/draft/<lang>.json`.
2. **Pre-existing Legacy Unit Test Drift (out of scope):**
   - `client/apps/tool-file-converter/src/converter.component.spec.ts` retains 8 legacy assertions matching hardcoded pre-i18n English template/registry strings.
3. **Unused Key Cleanup in `en.json` (minor hygiene, non-blocking):**
   - `node scripts/check-i18n.mjs` reports `80` unused-key warnings in `en.json` (zero parity errors).

Related documents:
- [`docs/i18n-status.md`](./i18n-status.md)
- [`docs/i18n-complete-report.json`](./i18n-complete-report.json)
- [`docs/glossary.md`](./glossary.md)
