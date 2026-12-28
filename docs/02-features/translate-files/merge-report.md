---
title: "Merge Discovery Report: origin/develop -> tools/TranslateFiles"
type: operations
status: completed
created: 2026-12-20
last_updated: 2026-12-20
owner: "translate-files"
related:
  - "[[02-features/translate-files/README]]"
  - "[[04-decisions/ADR-009-path-based-tools-host-migration]]"
  - "[[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]"
  - "[[05-changelog/CHANGELOG]]"
---

# STEP 0 Merge Discovery Report (`develop` / `origin/develop` → `tools/TranslateFiles`)

## 1. Branch Topology & Working-Tree State
- **Feature branch (`HEAD`):** `tools/TranslateFiles` at commit `ccf5234` (`checkpoint : supporting large file to translate`), plus **uncommitted local working-tree work** (Approach C PDF pipeline, `font_glyph_repair.py`, `23`-language canonical registry, `MAX_PDF_PAGES=500`, Mode B across 13 formats, tests, and docs).
- **Merge base:** `a2ea6f89f8b2d0971af7d919dc613c6ffddaa2f4` (`git merge-base origin/develop HEAD`).
- **Local `develop` vs `origin/develop`:**
  - Local `develop` sits at `a2ea6f8` (**0 commits ahead** of the branch point).
  - `origin/develop` sits at **`73f56fc`** (**16 commits ahead** of `a2ea6f8`).

### Commits on `origin/develop` Since Branch Point (`a2ea6f8..origin/develop`)
1. `2e15639` — `chore(airvault): gate backend beans, routes, queues, and crons behind AIRVAULT_ENABLED=false`
2. `0cd6a49` — `test(airvault): skip backend and frontend AirVault tests while disabled`
3. `b81c940` — `feat(airvault): gate frontend routes, workspace list, and admin options on AIRVAULT_ENABLED`
4. `2d9b648` — `docs(airvault): document soft-delete, AIRVAULT_ENABLED flag, and re-enable steps`
5. `5f9e781` — `docs(routing): record pre-migration audit and ADR-009 for path-based tools host`
6. `59ec40b` — `feat(config): add central tools.config.ts and standardize hyphenated tool slugs`
7. `fc91e71` — `feat(routing): migrate frontend tools to path-based tools host and fix subpath navigation`
8. `af2ae17` — `infra(proxy): add tools.acklet.com routing, 301 subdomain redirects, and 404 unknown hosts`
9. `5d695a7` — `feat(security): align cookie domain, CORS, CSP, and backend tool base URLs with tools.acklet.com`
10. `334743a` — `feat(seo): add sitemap.xml, robots.txt, and canonical tools.acklet.com URLs`
11. `dd4c686` — `test: align subdomain, pdf handoff, and manifest specs with tools host`
12. `49b0630` — `docs: record ADR-009 URL migration deliverables, URL mapping, and rollback steps`
13. `4d3d2ee` — `Logo added for the all tools`
14. `60f7622` — `Feedback / Share / Login / Translate  Donegit add .`
15. `4650b64` — `Optimized the layout and add Crop PDF and Organize PDF tools`
16. `73f56fc` — `Merge pull request #73 from shaikh-athar/tools/polishEcosystem`

### Commits on `tools/TranslateFiles` Since Branch Point (`a2ea6f8..HEAD`)
1. `ccf5234` — `checkpoint : supporting large file to translate` *(plus uncommitted working-tree feature work across 265 total paths)*

---

## 2. File Change Counts & Overlap (Likely Conflicts)
- **`origin/develop` (`a2ea6f8..origin/develop`):** `537` files changed.
- **`tools/TranslateFiles` (`a2ea6f8..HEAD` + uncommitted working tree):** `265` unique file paths changed/added.

### Exact Overlap Between Both Sides (`11` Files)
1. `client/packages/tool-registry/src/tools.manifest.ts`
2. `client/packages/tool-shell/src/index.ts`
3. `client/src/app/app.routes.ts`
4. `client/src/main.ts`
5. `docs/00-index/features-moc.md`
6. `docs/03-modules/tool-shell-and-registry.md`
7. `docs/05-changelog/CHANGELOG.md`
8. `server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java`
9. `server/acklet/src/main/resources/application.properties`
10. `server/acklet/src/main/resources/application.yaml`
11. `server/acklet/target/classes/application.properties` *(build artifact — do not hand-merge; regenerate via Maven)*

---

## 3. Translate Files Scope Breakdown
- **`origin/develop` changes touching Translate Files (`client/apps/tool-translate-files`, `server/acklet/src/main/java/com/code/acklet/translate`, `backend/translate-nllb`):** **0 files** (`none`).
- **`tools/TranslateFiles` committed + working-tree changes:**
  - `backend/translate-nllb/` (20 Python worker/provider/OCR/Approach C/HarfBuzz/test/requirements files)
  - `client/apps/tool-translate-files/` (Angular standalone app, 3 pages, precheck/registry/filename/preview utils, Vitest spec)
  - `server/acklet/src/main/java/com/code/acklet/translate/` (controller, config, 13 format handlers, NLLB/OCR/QA/verifier/job services)
  - `server/acklet/src/main/resources/translate-languages.json`, `fonts/*.ttf`, `server/acklet/src/test/java/com/code/acklet/translate/*`, `translate-fixtures/**`
  - `client/packages/tool-registry/src/manifests/translate-files.manifest.ts`, `scripts/*.py`, `docs/02-features/translate-files/*`

---

## 4. AirVault Dependency Audit (`origin/develop` & `tools/TranslateFiles`)
- **Core AirVault surface (currently soft-disabled via `AIRVAULT_ENABLED=false` on `origin/develop`):**
  - Frontend: `82` files under `client/src/tools/airvault/`
  - Backend main + test: `99` files under `server/acklet/src/*/java/com/code/acklet/airvault/`
  - Database migrations: `20` migrations (`V31`–`V50`, noting `V45__unified_feedback_system.sql` spans feedback)
  - Load test & docs: `server/acklet/src/test/resources/k6-ws-100k-loadtest.js`, `docs/04-decisions/ADR-002-retire-airvault-to-online-clipboard.md`, `docs/08-archive/tools/airvault`
- **Other tool directly importing / calling AirVault (`STOP & ASK` trigger per STEP 3c):**
  - **`tool-online-clipboard` backend:** [ClipboardService.java](../../../server/acklet/src/main/java/com/code/acklet/tool/tools/clipboard/service/ClipboardService.java) imports `AirVaultClipboardItem`, `AirVaultSharedClipboard`, `AirVaultClipboardItemRepository`, and `AirVaultSharedClipboardRepository` (via `ObjectProvider`), inspects `airvault.enabled`, and exposes legacy AirVault clipboard shares via `sourceType = "AIRVAULT"` (`ClipboardSearchMetadataDto.java`, tested by `ClipboardImportExportAndSecurityTest.java`).
  - **`tool-online-clipboard` frontend:** `clipboard-manager-modal.component.ts` and `clipboard-manager.models.ts` handle `'ACKLET' | 'AIRVAULT'` sources.
- **Non-tool platform / portal / feedback / routing / config references on `origin/develop`:**
  - `client/packages/shared/src/{tools.config.ts,operations.config.ts,operation-search.matcher.ts,subdomain.util.ts,subdomain.util.spec.ts}`
  - `client/src/app/{app.routes.ts,app.routes.spec.ts}`, `client/src/main.ts`, `client/src/environments/environment*.ts`, `client/src/app/core/{auth/auth.guard.ts,config/features.config.ts,config/tool-thresholds.ts,services/feature.service.ts,services/feedback.service.ts,services/workspace-state.service.ts}`, `client/src/app/pages/workspace/{admin/admin.ts,tools/tools.ts}`, `client/src/app/shared/icons/tool-icon-map.{ts,spec.ts}`, `client/packages/tool-shell/src/services/feedback-context.service.spec.ts`, `client/public/{robots.txt,test-share.html}`
  - `server/acklet/src/main/java/com/code/acklet/feedback/{dto/FeedbackRequest.java,entity/Feedback.java,service/FeedbackService.java,service/ToolFeedbackService.java}`, `PublicFeedbackControllerTest.java`, `application*.{properties,yaml}`, `.env.example`

---

## 5. Standards Conflicts & Items Already Partially/Fully Built on `origin/develop`
1. **Repo Host Standard (`tools.acklet.com` vs `tool.acklet.com`):** `origin/develop` implements **ADR-009** (`tools.acklet.com` / `tools.localhost:4200` + `tools.localhost:3000` Caddy proxy and permanent 301 redirects), whereas STEP 3a names `tool.acklet.com` (singular). Keeping ADR-009 (`tools.acklet.com`) avoids breaking 537 migrated files (with optional `tool.acklet.com` redirect if desired).
2. **Feature-Branch Uncommitted Changes:** `tools/TranslateFiles` has uncommitted changes in overlapping files (`tools.manifest.ts`, `tool-shell/src/index.ts`, `app.routes.ts`, `main.ts`, `SecurityConfig.java`, `application.properties`, `application.yaml`, `docs/`), requiring explicit permission to commit/checkpoint before branching and merging.
3. **Already Implemented on `origin/develop` (needs wiring into `tool-translate-files`, plus scope confirmation):**
   - **Shared shell / logo / transfer / paste / toast / feedback / auth / cloud / i18n:** `ts-acklet-logo.component.ts`, `tool-icon.component.ts`, `file-transfer.service.ts`, `PublicFeedbackController` (`/api/feedback`), `AuthController` (`/api/v1/auth/google/*`), `CloudStorageController` (`GOOGLE`, `DROPBOX`, `ONEDRIVE` with AES-GCM `CloudTokenStore`), and `ToolI18nService` (25 JSON UI locale bundles from `60f7622`).

---

## 6. Feature Branch & Post-Merge Verification Matrix
- **Pre-Merge `origin/develop` (`73f56fc`) Baseline (verified in clean worktree before merge):**
  - Java (`CloudStorageServiceTest, GoogleDriveApiClientTest, GoogleIntegrationControllerTest, UnifiedMultiAccountCloudTest, AuthControllerSessionLogoutTest, AuthServiceLogoutCloudTest, PublicFeedbackControllerTest, ClipboardImportExportAndSecurityTest`): `29 passed, 0 failed, 0 skipped`
  - Vitest (6 shared/tool-shell non-icon specs): `36 passed, 0 failed` (`tool-i18n-platform.spec.ts` required `npm install` for `@animateicons/angular`)
- **Pre-Merge `tools/TranslateFiles` Baseline:**
  - Java (`TranslatePipelineUnitTest, TranslateJobServiceIntegrationTest, TranslateFormatsIntegrationTest, TranslateNllbEngineIntegrationTest, ModeBAllFormatsIntegrationTest`): `34 passed, 0 failed, 0 skipped`
  - Python (`backend/translate-nllb/.venv/bin/pytest -q`): `26 passed, 0 failed`
  - Frontend (`translate-precheck.spec.ts, language-registry.util.spec.ts`): `2 files, 11 tests passed`
- **Post-Merge Baseline (`568537d`, before AirVault removal & STEP 3 changes):**
  - Java (13-class combined golden + platform suite): `63 passed, 0 failed, 0 skipped`
  - Python (`pytest -q`): `26 passed, 0 failed`
  - Frontend (8 core Vitest specs): `8 files, 47 tests passed`

---

## 7. Conflict Log & Resolutions (`origin/develop` -> `tools/TranslateFiles`)
| File | Feature Intent | `origin/develop` Intent | Resolution & Reason |
|---|---|---|---|
| `client/src/app/app.routes.ts` | Portal redirect for `translate-files` / `file-translator` | Gate AirVault (`airvaultEnabledGuard`), add `pdf-organize` & `pdf-crop` redirects | Combined all portal tool redirect routes on `ToolsRedirectComponent`; subsequently removed `airvault` routes in STEP 3c |
| `client/src/main.ts` | Bootstrap `tool-translate-files` on `translate-files.*` / `/translate-files` | Consolidated `tools.acklet.com/<slug>` (`bootstrapToolBySlug`) + `airvaultEnabled` gating | Kept `origin/develop` ADR-009 host dispatch and added `else if (slug === 'translate-files')` loader; removed `airvaultEnabled` in STEP 3c |
| `server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java` | Permit/CSRF-ignore `/api/v1/translate/**` | Permit/CSRF-ignore `/api/v1/cloud/**`, `/integrations/**`, `/api/feedback/**` + `tools.*` CSP | Kept combined CSRF ignore patterns, CSP origins, and endpoint permissions without loosening any auth rule |
| `server/acklet/src/main/resources/application.properties` | NLLB/OCR/500-page Translate Files config properties | Shared cloud storage connector & AI provider properties | Preserved both configuration blocks verbatim without altering Translate Files engine settings |
| `docs/00-index/features-moc.md` | Index `translate-files` | Index `pdf-organize`, `pdf-crop`, updated catalog | Combined all entries cleanly (`translate-files` + updated platform tools) |
| `docs/03-modules/tool-shell-and-registry.md` | Document `translate-files` registration (`21` -> `23` live IDs) | Document `@acklet/icons`, Feedback, i18n, Smart Suggestions, and Logo polish | Combined both doc histories chronologically |
| `docs/05-changelog/CHANGELOG.md` | Chronological `Translate Files` entries (`2026-12-17..20`) | Chronological platform feature entries (`tools.acklet.com`, icons, feedback, i18n) | Kept all dated entries chronologically without dropping either branch's history |
| `server/acklet/target/classes/application.properties` | Build artifact | Build artifact | Reset and regenerated via Maven build instead of hand-merging |

---

## 8. Post-STEP 3 Final State & Unresolved/Deferred Items
- **Branch Consolidation:** `origin/develop` (`73f56fc`) was merged cleanly into **`tools/TranslateFiles`** (`568537d`, parent feature checkpoint `4953138`), and the temporary `merge/develop-into-translate-files` branch was deleted. Final post-merge changes remain uncommitted in the `tools/TranslateFiles` working tree for manual review and commit.
- **AirVault Removal (STEP 3c):** Removed 82 frontend files (`client/src/tools/airvault/`), 99 backend main+test files (`server/acklet/src/*/java/com/code/acklet/airvault/`), `k6-ws-100k-loadtest.js`, `test-share.html`, active AirVault routes/guards/flags/icon entries; decoupled `ClipboardService.java` (`checkAirVaultShareAsDto`, `buildAirVaultSearchMetadata`), `ClipboardSearchMetadataDto.java`, `clipboard-manager.models.ts`, and `clipboard-manager-modal.component.ts`. Archived Flyway migrations `V31`–`V50` in place without dropping DB tables.
- **STEP 3a–i Integration Summary:** Aligned `translate-files` onto `tools.acklet.com/translate-files` (+ `301` redirects from `translate-files.*`, `file-translator.*`, and `tool.*` in `Caddyfile` / `infra/Caddyfile.prod` / `subdomain.util.ts`), connected cross-tool transfers (`FileTransferService` + `manifest.capabilities` + `<ts-next-step-suggestions>`), added `translate-files` to `ToolFeedbackService` allowlist (`401` Google login gate on `/api/feedback*` & cloud export endpoints `/api/v1/cloud/*/export*` & `/api/v1/integrations/google/upload`), added `TranslateFilesIconComponent`, wired Google Drive / Dropbox export & OneDrive/Drive/Dropbox import, enabled shared `Ctrl+V` file paste (`DropZoneDirective` + `TranslateInputComponent`), ensured unique route titles / focus-managed `<h1>` headings / accessible labels, and wired `ToolI18nService` across all 26 locale JSON files (`check:i18n` clean).
- **Deferred:** OneDrive upload/export (`Files.ReadWrite` scope + Microsoft Graph PUT upload) remains deferred while OneDrive import uses minimal `Files.Read` scope; saved-history server persistence remains gated on `/workspace/history` (`authGuard`).
