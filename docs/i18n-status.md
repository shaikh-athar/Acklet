# Acklet Platform i18n Verification Status

**Last Verified:** 2026-12-22T10:56:00Z (post duplicate-draft cleanup)
**Approved Menu Locales (26 / 26):** All 26 configured languages in `client/packages/shared/src/i18n/languages.config.ts` are verified and approved (`approved: true`). **0 unapproved or missing locales remain.**

## Repository Footprint & Canonical Storage

- **Canonical runtime dictionaries:** [`client/public/assets/i18n/`](../client/public/assets/i18n/) (`26` `.json` files, `19M` total).
- **Review tracking:** [`locales/draft/status.json`](../locales/draft/status.json) (`4.0K` retained).
- **Removed duplicate/legacy draft trees (`~45M` saved in repo):** `client/public/assets/i18n/draft/` (`19M`), `locales/draft/*.json` except `status.json` (`19M`), and `client/i18n-drafts/` (`6.9M`).
- **Production build output:** `client/dist/acklet-portal/browser/assets/i18n/` reduced from `41M` to `21M` (`client/dist/acklet-portal/browser/assets/i18n/draft/` removed).
- **Git-ignored generated artifacts (`.gitignore`):** `test-results/`, `docs/i18n-reports/`, `docs/i18n-complete-report.json`, `docs/i18n-coverage.json`, `docs/i18n-scan.json`, `docs/i18n-sweep-report.json`, `docs/i18n-extract-summary.json`, `.i18n-nllb-checkpoint*.json`.

## Full Sweep Verification Summary (`26 / 26` Locales)

| Locale | Font Stack | Dir | Approved | Full Audit (`167` routes) | Elements Inspected | Failures | Smoke Suite |
|---|---|---|---|---|---|---|---|
| `en` | `latin` | `ltr` | `true` | **PASS** | 21,426 | 0 | **PASS** |
| `es` | `latin` | `ltr` | `true` | **PASS** | 21,604 | 0 | **PASS** |
| `fr` | `latin` | `ltr` | `true` | **PASS** | 21,556 | 0 | **PASS** |
| `de` | `latin` | `ltr` | `true` | **PASS** | 21,619 | 0 | **PASS** |
| `it` | `latin` | `ltr` | `true` | **PASS** | 21,618 | 0 | **PASS** |
| `pt` | `latin` | `ltr` | `true` | **PASS** | 21,628 | 0 | **PASS** |
| `hi` | `devanagari` | `ltr` | `true` | **PASS** | 21,605 | 0 | **PASS** |
| `ja` | `cjk-jp` | `ltr` | `true` | **PASS** | 21,575 | 0 | **PASS** (`7.4s`) |
| `ko` | `cjk-kr` | `ltr` | `true` | **PASS** | 21,415 | 0 | **PASS** (`6.3s`) |
| `zh-CN` | `cjk-sc` | `ltr` | `true` | **PASS** | 21,173 | 0 | **PASS** (`6.6s`) |
| `zh-TW` | `cjk-tc` | `ltr` | `true` | **PASS** | 21,489 | 0 | **PASS** (`6.3s`) |
| `ru` | `cyrillic` | `ltr` | `true` | **PASS** | 21,498 | 0 | **PASS** (`6.8s`) |
| `uk` | `cyrillic` | `ltr` | `true` | **PASS** | 21,573 | 0 | **PASS** (`5.4s`) |
| `ar` | `arabic` | `rtl` | `true` | **PASS** | 21,603 | 0 | **PASS** (`7.8s`) |
| `th` | `thai` | `ltr` | `true` | **PASS** | 21,626 | 0 | **PASS** (`7.2s`) |
| `el` | `greek` | `ltr` | `true` | **PASS** | 21,547 | 0 | **PASS** (`7.3s`) |
| `bg` | `cyrillic` | `ltr` | `true` | **PASS** | 21,627 | 0 | **PASS** (`7.0s`) |
| `nl` | `latin` | `ltr` | `true` | **PASS** | 21,639 | 0 | **PASS** (`6.4s`) |
| `pl` | `latin` | `ltr` | `true` | **PASS** | 21,582 | 0 | **PASS** (`6.8s`) |
| `sv` | `latin` | `ltr` | `true` | **PASS** | 21,625 | 0 | **PASS** (`7.0s`) |
| `tr` | `latin` | `ltr` | `true` | **PASS** | 21,615 | 0 | **PASS** (`6.4s`) |
| `vi` | `latin` | `ltr` | `true` | **PASS** | 21,649 | 0 | **PASS** (`7.0s`) |
| `id` | `latin` | `ltr` | `true` | **PASS** | 21,540 | 0 | **PASS** (`6.1s`) |
| `ms` | `latin` | `ltr` | `true` | **PASS** | 21,610 | 0 | **PASS** (`6.8s`) |
| `ca` | `latin` | `ltr` | `true` | **PASS** | 21,629 | 0 | **PASS** (`7.1s`) |
| `sw` | `latin` | `ltr` | `true` | **PASS** | 21,637 | 0 | **PASS** (`7.0s`) |

- **Total verified routes:** `26 × 167 = 4,342` routes (`560,708` inspected elements), **`0` failures** across all `26` per-language reports in `docs/i18n-reports/*.json` (merged into [`docs/i18n-complete-report.json`](./i18n-complete-report.json)).
- **Playwright Sweep Harness:** Uses build-once + static SPA server ([`e2e/serve-dist.mjs`](../e2e/serve-dist.mjs)) in [`e2e/playwright.config.ts`](../e2e/playwright.config.ts), `**/api/**` mocking, per-language report persistence (`docs/i18n-reports/<lang>.json`), and `SWEEP_MODE=fast|full`.

## Dictionary & Parity Counts

- Canonical source ([`client/public/assets/i18n/en.json`](../client/public/assets/i18n/en.json)): **10,852** string leaf entries (**10,861** flattened keys checked by `scripts/check-i18n.mjs`).
- All `25` non-English locales (`es`, `fr`, `de`, `it`, `pt`, `hi`, `ja`, `ko`, `zh-CN`, `zh-TW`, `ru`, `uk`, `ar`, `th`, `el`, `bg`, `nl`, `pl`, `sv`, `tr`, `vi`, `id`, `ms`, `ca`, `sw`): **10,852 / 10,852** string leaves (`100%` key and `{{placeholder}}` parity, `0` sentinel leaks, `0` empty values), stored canonically in `client/public/assets/i18n/<lang>.json`.

## Checks Run After Final Edits

1. `node scripts/check-i18n.mjs` — **PASS** (`26` locales checked against `10,861` flattened keys, `0` errors, **`0` missing draft warnings**; `80` unused-key warnings in `en.json`).
2. `node scripts/check-template-i18n.mjs` — **PASS** (`0` new hardcoded template strings beyond 90 legacy baseline files / 290 baseline entries).
3. `cd client && npx ng build acklet-portal --configuration production` — **PASS** (`1m18s`, exit `0`).
4. `cd client && npx tsc -b --noEmit && npx ngc -p tsconfig.app.json --noEmit` — **PASS**.
5. `SWEEP_MODE=full SWEEP_INCLUDE_UNAPPROVED=1 SWEEP_PORT=4212 ... e2e/i18n-complete.spec.ts` — **PASS** (`26/26` locales across `167` routes each, `0` failures).
6. `SWEEP_PORT=4212 SWEEP_LANGS=nl,pl,sv,tr,vi,id,ms,ca,sw e2e/i18n-smoke.spec.ts` — **PASS** (`9/9` tests in `1.1m`).
7. Post-cleanup verification (`2026-12-22`): `node scripts/check-i18n.mjs` — **PASS** (`26` locales, `10,861` leaf keys, `0` errors), `node scripts/check-template-i18n.mjs` — **PASS**, targeted Vitest suite (`tool-i18n-platform.spec.ts`, `temp-email-i18n-share.spec.ts`, `clipboard-i18n.spec.ts`, `timezone-i18n.spec.ts`, `language.service.spec.ts`, `image-compressor-i18n.spec.ts`, `image-converter-i18n.spec.ts`, `i18n-config-parity.spec.ts`) — **PASS** (`8/8` files, `25/25` tests), `cd client && npx ng build acklet-portal --configuration production` — **PASS** (`assets/i18n` = `21M`, `assets/i18n/draft/` absent).

## Native Speaker Review Needed

All 25 machine-translated locale files (`client/public/assets/i18n/<lang>.json`) are pending native-speaker tone and phrasing review — highest priority: `sw`, `ca`, `ms`, `tr`, `vi`, `ar` (RTL tone/punctuation), `th` (segmentation), and `hi`.

Related documents:
- [`docs/i18n-remaining.md`](./i18n-remaining.md)
- [`docs/i18n-root-cause.md`](./i18n-root-cause.md)
- [`docs/i18n-complete-report.json`](./i18n-complete-report.json)
- [`docs/glossary.md`](./glossary.md)
