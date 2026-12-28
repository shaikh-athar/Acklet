---
title: "STEP 0 Merge Discovery Report: origin/develop -> Feature Branches"
type: operations
status: done
created: 2026-12-20
last_updated: 2026-12-20
owner: "acklet-platform"
related:
  - "../02-features/background-remover/README.md"
  - "../02-features/watermark-remover/README.md"
  - "../04-decisions/ADR-002-retire-airvault-to-online-clipboard.md"
  - "../05-changelog/CHANGELOG.md"
---

# STEP 0: Merge Discovery Report

## 1. Critical Workspace & Scope Findings
- **Active Workspace (`/Users/ayaz/Acklet 2`):** Checked out to **`tools/Watermark&BGRemover`** at commit `64418ff` (`checkpoint 1 : bg remover working good`, clean working tree), **1 commit ahead** of the branch point `a2ea6f8`.
- **Translate Files Location:** None of `client/apps/tool-translate-files/`, `server/acklet/src/main/java/com/code/acklet/translate/`, or `backend/translate-nllb/` exist on **`tools/Watermark&BGRemover`** or **`origin/develop`**. Those live on sibling worktree `/Users/ayaz/Acklet 3` (**`tools/TranslateFiles`**, commit `ccf5234` + `docs/02-features/translate-files/merge-report.md`).
- **`develop` vs `origin/develop`:** Local `develop` sits at `a2ea6f8` (0 commits ahead of branch point). `origin/develop` sits at `73f56fc` (**16 commits ahead** of `a2ea6f8`, already containing `PR #73` from `tools/polishEcosystem`!).
- **Repo Standards Conflict (`STEP 3a`):** `origin/develop` already implements **ADR-009** using **`tools.acklet.com`** (plural) and `http://tools.localhost:4200` (with 301 subdomain redirects in `Caddyfile` / `infra/Caddyfile.prod`), whereas the prompt asks for `tool.acklet.com` (singular).

---

## 2. Commit History Since Branch Point (`a2ea6f8`)

### Commits on `origin/develop` (`a2ea6f8..73f56fc`, 16 commits)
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

### Commits on Current Branch `tools/Watermark&BGRemover` (`a2ea6f8..64418ff`, 1 commit)
1. `64418ff` — `checkpoint 1 :  bg remover working good` (66 files added/modified for Background Remover, Watermark Remover, Java ONNX Runtime / OpenCV vision core, manifests, docs, and benchmark suite).

### Commits on Sibling Branch `tools/TranslateFiles` (`a2ea6f8..ccf5234`, 1 commit)
1. `ccf5234` — `checkpoint : supporting large file to translate` (`272` files shown in commit stats across `backend/translate-nllb/`, `client/apps/tool-translate-files/`, registry/routes, scripts, and `docs/02-features/translate-files/`).

---

## 3. File Change Counts & Overlap (Likely Merge Conflicts)

- **`origin/develop` (`a2ea6f8..origin/develop`):** `537` files changed (including `tools.config.ts`, `ts-acklet-logo.component.ts`, `tool-icon-map.ts`, `PublicFeedbackController`, `CloudStorageController` + `GoogleDriveProvider` / `OneDriveProvider` / `DropboxProvider` + `CloudTokenStore`, `AuthController`, `ToolI18nService`, `SecurityConfig.java`, `application*.yaml/.properties`, Flyway `V60`–`V65`, and Crop/Organize PDF).
- **`tools/Watermark&BGRemover` (`a2ea6f8..64418ff`):** `66` files changed.

### Likely Conflicts Between `origin/develop` (`73f56fc`) and `tools/Watermark&BGRemover` (`64418ff`) (`11` files)
1. `client/packages/shared/src/subdomain.util.ts`
2. `client/packages/tool-registry/src/index.ts`
3. `client/packages/tool-registry/src/manifests/watermark-remover.manifest.ts`
4. `client/packages/tool-registry/src/tools.manifest.ts`
5. `client/packages/tool-shell/src/components/icon/ts-icon-map.ts`
6. `client/src/app/app.routes.ts`
7. `client/src/main.ts`
8. `docs/00-index/features-moc.md`
9. `docs/05-changelog/CHANGELOG.md`
10. `server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java`
11. `server/acklet/src/main/resources/application.yaml`

### Likely Conflicts Between `origin/develop` (`73f56fc`) and `tools/TranslateFiles` (`ccf5234`) (`11` files)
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
11. `server/acklet/target/classes/application.properties` *(build output — regenerate via Maven)*

---

## 4. Translate Files Isolation Inventory
- **`origin/develop` (`a2ea6f8..73f56fc`):** `0` files touching `client/apps/tool-translate-files`, `server/acklet/src/main/java/com/code/acklet/translate`, or `backend/translate-nllb`.
- **`tools/Watermark&BGRemover` (`a2ea6f8..64418ff`):** `0` files touching Translate Files.
- **`tools/TranslateFiles` (`ccf5234`, in `/Users/ayaz/Acklet 3`):** Contains `backend/translate-nllb/` (20 files), `client/apps/tool-translate-files/` (18 files), `translate-files.manifest.ts`, `scripts/*.py`, and `docs/02-features/translate-files/README.md`.

---

## 5. AirVault Dependencies & Stop-Before-Removal Inventory
Currently on `origin/develop`, AirVault is soft-disabled (`AIRVAULT_ENABLED=false`) across `220` paths (`client/src/tools/airvault/`, `server/acklet/src/*/java/com/code/acklet/airvault/`, `V31`–`V50` DB migrations). **Another active tool directly imports/calls AirVault (`STEP 3c` stop trigger):**
1. **`tool-online-clipboard` Backend Dependency (`origin/develop`):**
   - `server/acklet/src/main/java/com/code/acklet/tool/tools/clipboard/service/ClipboardService.java` imports:
     - `com.code.acklet.airvault.entity.AirVaultClipboardItem`
     - `com.code.acklet.airvault.entity.AirVaultSharedClipboard`
     - `com.code.acklet.airvault.repository.AirVaultClipboardItemRepository`
     - `com.code.acklet.airvault.repository.AirVaultSharedClipboardRepository`
   - Calls `isAirVaultEnabled()`, `checkAirVaultShareAsDto(...)`, and `buildAirVaultSearchMetadata(...)`.
   - `ClipboardSearchMetadataDto.java` & `ClipboardImportExportAndSecurityTest.java` reference `sourceType = "AIRVAULT"`.
2. **`tool-online-clipboard` Frontend Dependency (`origin/develop`):**
   - `client/apps/tool-online-clipboard/src/models/clipboard-manager.models.ts` includes `sourceType: 'ACKLET' | 'AIRVAULT'`.
3. **Portal / Config / Feedback / Docs / Migrations References:**
   - `client/src/app/app.routes.ts` (`/tools/app/airvault` redirect -> `tools/clipboard`), `client/src/environments/environment*.ts` (`getAirVaultUrl`, `features.airvaultEnabled`), `client/src/app/core/config/tool-thresholds.ts`, `client/src/app/core/services/{workspace-state.service.ts,feedback.service.ts}`, `client/src/app/pages/workspace/{admin/admin.ts,tools/tools.ts}`, `client/public/test-share.html`.
   - `server/acklet/src/main/java/com/code/acklet/feedback/{dto/FeedbackRequest.java,entity/Feedback.java,service/FeedbackService.java}` and Flyway migrations `V31`–`V50`.
   - Docs: `../04-decisions/ADR-002-retire-airvault-to-online-clipboard.md` and `../08-archive/tools/airvault/`.

---

## 6. Already Implemented on `origin/develop` vs Pending Decisions
- **Already on `origin/develop`:** `tools.acklet.com` path routing (`ADR-009` + 301 subdomain redirects), shared header/shell (`ts-shell` + `FileTransferService`), shared logo (`ts-acklet-logo` + `tool-icon-map`), feedback (`PublicFeedbackController`), OAuth cloud import/export (`GoogleDriveProvider`, `OneDriveProvider`, `DropboxProvider`, encrypted `CloudTokenStore`), and Auth/Login (`AuthController` + JWT).
- **Decisions Needed Before Executing Merge/Removal:**
  1. Confirm workspace & target branch (`Acklet 2` `tools/Watermark&BGRemover` vs `Acklet 3` `tools/TranslateFiles` vs combining both).
  2. Confirm whether to keep repo standard **`tools.acklet.com`** (per ADR-009) or rename to **`tool.acklet.com`**.
  3. Confirm how to handle **`tool-online-clipboard`**'s AirVault imports (`ClipboardService.java` / `clipboard-manager.models.ts`) and whether to delete or archive AirVault DB tables (`V31`–`V50`).
  4. Confirm login method(s) to enforce, third-party drive platforms beyond Google Drive / OneDrive / Dropbox (if any), and the exact scope of **`"translation other"`**.

---

## 7. Merge Strategy & Conflict Log (`STEP 1`)
Merged `origin/develop` (`73f56fc`) into `tools/Watermark&BGRemover` (`64418ff`) with `--no-commit` (initially staged via `merge/develop-into-wm-bg-remover`, then placed directly onto `tools/Watermark&BGRemover` with the extra branch removed and the working tree left uncommitted for manual review/commit per repository permissions rules). Five overlapping files auto-merged cleanly (`tools.manifest.ts`, `index.ts`, `ts-icon-map.ts`, `features-moc.md`, `application.yaml`), and `6` conflicted files were resolved manually and marked resolved in the index:

| # | File | `HEAD` (`tools/Watermark&BGRemover`) Intent | `origin/develop` (`73f56fc`) Intent | Resolution | Reason |
|---|---|---|---|---|---|
| 1 | `client/packages/shared/src/subdomain.util.ts` | Kept `SAME_ORIGIN_ROUTE_TOOLS` map for same-origin portal tool routes | Adopted `ADR-009` unified `tools.acklet.com/<slug>` routing and removed `SAME_ORIGIN_ROUTE_TOOLS` | Took `origin/develop` (`ADR-009`) and added `background-remover` (`remove-bg`) into `TOOLS_CONFIG` (`tools.config.ts`) + `KNOWN_TOOL_SUBPATHS` (`operations.config.ts`) | Aligns all 23 tools under `tools.acklet.com/<slug>` while keeping `/background-remover/upload` and `/result` working |
| 2 | `client/packages/tool-registry/src/manifests/watermark-remover.manifest.ts` | Set `executionMode: 'cloud'`, `requiresBackend: true`, and `subdomain: 'watermark-remover'` | Removed `subdomain`, kept `executionMode: 'browser'`, and required `capabilities` for `capability-graph.spec.ts` | Removed `subdomain` (`ADR-009`), kept `executionMode: 'cloud'` + `requiresBackend: true` for Java ONNX/OpenCV backend, and retained `capabilities` | Preserves cloud ONNX execution without breaking `ADR-009` or `capability-graph.ts` |
| 3 | `client/src/app/app.routes.ts` | Added portal routes for `background-remover`, `watermark-remover`, and legacy tool paths | Routed legacy tool paths via `ToolsRedirectComponent` -> `tools.acklet.com/<slug>` and gated AirVault | Took `ToolsRedirectComponent` delegation from `origin/develop` while keeping `background-remover`, `remove-bg`, `background-remover/:sub`, `watermark-remover`, `watermark`, `watermark-remover/:sub`; then removed AirVault routes | Preserves both tools' direct entry paths and redirects cleanly onto `tools.acklet.com` |
| 4 | `client/src/main.ts` | Per-tool `is*Path` dispatchers + router bootstrap for `background-remover` and `watermark-remover` | Unified `isToolsHubHostname` + `resolveOperationRouteFromPath` + `bootstrapToolBySlug` + legacy subdomain redirect | Used `origin/develop`'s unified host dispatcher + updated `bootstrapToolBySlug` to mount `provideRouter(backgroundRemoverRoutes)` and `provideRouter(watermarkRemoverRoutes)` (removing AirVault branch) | Preserves 3-page routed apps (`/`, `/upload`, `/result`) inside unified `tools.acklet.com` host |
| 5 | `server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java` | Added `/api/background-remover/**` and `/api/watermark-remover/**` to CSRF ignore matchers | Added `/api/v1/cloud/**`, `/api/v1/integrations/**`, `/integrations/**`, and `/api/feedback/**` | Combined BOTH matcher lists so vision, cloud OAuth, and public feedback endpoints all pass Spring Security | Non-overlapping endpoints; preserves security policies of both branches |
| 6 | `docs/05-changelog/CHANGELOG.md` | Recorded `2026-12-17`, `2026-12-18`, and `2026-12-20` vision tool changelog rows | Recorded `2026-12-11`..`2026-12-17` AirVault, `ADR-009`, Cloud, Operation Pages, Feedback, Share, and PDF Crop/Organize rows | Combined all rows chronologically from both branches and appended the `2026-12-20` merge entry | Preserves full append-only audit history |

---

## 8. AirVault Removal & `tool-online-clipboard` Detachment (`STEP 3c`)
- **Database History Preserved:** Flyway migrations `server/acklet/src/main/resources/db/migration/V31`–`V50` remain untouched on disk; no database tables or stored rows were dropped.
- **Detached Online Clipboard (`ACKLET`-only):** Removed `AirVaultClipboardItem`, `AirVaultSharedClipboard`, repository providers, `isAirVaultEnabled()`, `checkAirVaultShareAsDto`, and `buildAirVaultSearchMetadata` from `ClipboardService.java`; removed `AIRVAULT` marker from `ClipboardSearchMetadataDto.java` and `clipboard-manager.models.ts`; cleaned comments in `clipboard-manager-modal.component.ts` and property override in `ClipboardImportExportAndSecurityTest.java`.
- **Removed AirVault Code, Routes, Config, and Docs:** Deleted `client/src/tools/airvault/`, `client/public/test-share.html`, `server/acklet/src/main/java/com/code/acklet/airvault/`, `server/acklet/src/test/java/com/code/acklet/airvault/`, and `server/acklet/src/test/resources/k6-ws-100k-loadtest.js`; removed `AIRVAULT_TOOL_CONFIG`, `includeAirvault` parameters, `airvaultEnabledGuard`, `airvaultEnabled` flags, `getAirVaultUrl()`, workspace/admin/feedback mock entries, and `application*.yaml/.properties` + `.env.example` AirVault flags.

---

## 9. Changed Files Grouped by Topic (`STEP 3` & `STEP 5`)
- **a. Tools Host (`tools.acklet.com`, `ADR-009`) & Routing:**
  - `client/packages/shared/src/{tools.config.ts,operations.config.ts,subdomain.util.ts,subdomain.util.spec.ts,operation-search.matcher.ts}`
  - `client/src/main.ts`, `client/src/app/app.routes.ts`
  - `Caddyfile`, `infra/Caddyfile.prod`, `scripts/generate-sitemap.mjs`, `client/public/sitemap.xml`
- **b. Unified Shell & Tool Manifests (`tool-registry`):**
  - `client/packages/tool-registry/src/manifests/{background-remover.manifest.ts,watermark-remover.manifest.ts}`
  - `client/packages/tool-shell/src/hub/hub-home.component.ts`
- **c. Remove AirVault:**
  - Deleted `client/src/tools/airvault/**`, `client/public/test-share.html`, `server/acklet/src/main/java/com/code/acklet/airvault/**`, `server/acklet/src/test/java/com/code/acklet/airvault/**`, `server/acklet/src/test/resources/k6-ws-100k-loadtest.js`
  - Cleaned `ClipboardService.java`, `ClipboardSearchMetadataDto.java`, `ClipboardImportExportAndSecurityTest.java`, `clipboard-manager.models.ts`, `clipboard-manager-modal.component.ts`, `FeedbackRequest.java`, `Feedback.java`, `FeedbackService.java`, `application*.yaml`, `application.properties`, `.env.example`, `auth.guard.ts`, `features.config.ts`, `tool-thresholds.ts`, `feature.service.ts`, `feedback.service.ts`, `workspace-state.service.ts`, `admin.ts`, `tools.ts`, `environment*.ts`, `app.routes.spec.ts`, `tool-icon-map.spec.ts`
- **d. Feedback & Share:**
  - `client/packages/tool-shell/src/config/feedback.config.ts`, `client/packages/tool-shell/src/services/feedback-context.service.ts`
  - `server/acklet/src/main/java/com/code/acklet/feedback/service/ToolFeedbackService.java`
  - `client/apps/tool-background-remover/src/pages/bg-remover-output.component.ts`, `client/apps/tool-watermark-remover/src/pages/wm-remover-output.component.ts`
- **e. Shared Logo & Per-Tool Marks:**
  - `client/packages/tool-shell/src/components/icon/{ts-acklet-logo.component.ts,ts-acklet-logo.component.spec.ts,tool-icon.component.ts}`
  - `client/src/app/shared/icons/tool-icon-map.ts` (added `background-remover` with unique `Layers` animated icon)
- **f. Cloud Import & Export (Google Drive, Dropbox, OneDrive import):**
  - `client/apps/tool-background-remover/src/pages/bg-remover-output.component.ts`, `client/apps/tool-watermark-remover/src/pages/wm-remover-output.component.ts` (Output export to Google Drive & Dropbox; Landing hero already provides Drive, Dropbox, OneDrive import)
- **g. `Ctrl+C` / `Ctrl+V` Paste Validation:**
  - `client/packages/tool-shell/src/components/ui/file-dropzone/{file-dropzone.component.ts,file-dropzone.component.spec.ts}`
  - `client/apps/tool-background-remover/src/pages/{bg-remover-landing.component.ts,bg-remover-input.component.ts}`
  - `client/apps/tool-watermark-remover/src/pages/{wm-remover-landing.component.ts,wm-remover-input.component.ts}`
- **h. Headings, Route Titles, Focus & Accessibility:**
  - `client/apps/tool-background-remover/src/{app/app.component.ts,routes.ts,pages/bg-remover-landing.component.ts,pages/bg-remover-input.component.ts,pages/bg-remover-output.component.ts,pages/bg-remover.routes.spec.ts}`
  - `client/apps/tool-watermark-remover/src/{app/app.component.ts,app/app.component.spec.ts,routes.ts,pages/wm-remover-input.component.ts,pages/wm-remover-output.component.ts}`
  - `client/packages/tool-shell/src/components/ui/progress-bar/progress-bar.component.ts`
- **i. Security & Docs:**
  - `server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java`
  - `docs/00-index/features-moc.md`, `docs/02-features/{background-remover,watermark-remover,online-clipboard}/README.md`, `docs/05-changelog/CHANGELOG.md`, `docs/07-operations/merge-discovery-report.md`

---

## 10. Verification Results (`STEP 1` & `STEP 4`)
- **Pre-Merge Feature Branch (`tools/Watermark&BGRemover` `64418ff`):**
  - `node scripts/verify.mjs -A --frontend`: PASSED (`check:glass`, `check-shell-isolation`, `tsc -b --noEmit`, `subdomain.util.spec.ts`).
  - `VisionControllersTest`: PASSED (`2/2`) standalone (earlier failed once under parallel CPU contention with Vitest).
- **Post-Merge Static & Type Checks (after final code edit):**
  - `node scripts/generate-sitemap.mjs`: Generated `166` URLs (`124` ready operations).
  - `node scripts/check-glass.mjs`: PASSED.
  - `node scripts/check-shell-isolation.mjs`: PASSED.
  - `node scripts/check-i18n.mjs`: Parity passed (`26` locales / `1988` keys; `1` pre-existing unused-key warning `suggestions.debugTitle` from `origin/develop`).
  - `cd client && npx tsc -b --noEmit && npx tsc -p tsconfig.app.json --noEmit`: PASSED (`exit 0`, `0` errors).
  - `npm --prefix client run build -- --configuration development`: PASSED (`acklet-portal` built in `72.394s`).
- **Post-Merge Vitest Suite (after final test edit):**
  - `cd client && npx vitest run packages/shared packages/tool-registry packages/tool-shell src/app/app.routes.spec.ts src/app/shared/icons/tool-icon-map.spec.ts apps/tool-background-remover apps/tool-watermark-remover`: **`54/54` test files passed, `283/283` tests passed** (includes `subdomain.util.spec.ts`, `operations.config.spec.ts`, `operation-search.matcher.spec.ts`, `capability-graph.spec.ts`, `tool-icon-map.spec.ts`, `app.routes.spec.ts`, `file-dropzone.component.spec.ts`, `ts-acklet-logo.component.spec.ts`, `bg-remover.routes.spec.ts`, `app.component.spec.ts`, `feedback-components.spec.ts`, `cloud-file-picker.component.spec.ts`, and all `watermark-remover` unit specs).
- **Post-Merge Backend Maven Tests (after final backend edit, Java 21):**
  - `./mvnw test -Dtest=VisionControllersTest,BgRemoverPipelineTest,WmRemoverPipelineTest,ClipboardImportExportAndSecurityTest,PublicFeedbackControllerTest,CloudStorageServiceTest,GoogleIntegrationControllerTest,AuthControllerSessionLogoutTest`: **PASSED (`29/29` tests, `0` failures, `0` errors, `0` skipped)**:
    - `BgRemoverPipelineTest`: `3/3` (`birefnet-lite.onnx`, `u2netp.onnx`)
    - `WmRemoverPipelineTest`: `2/2`
    - `VisionControllersTest`: `2/2`
    - `ClipboardImportExportAndSecurityTest`: `4/4`
    - `PublicFeedbackControllerTest`: `7/7`
    - `CloudStorageServiceTest`: `7/7`
    - `GoogleIntegrationControllerTest`: `1/1`
    - `AuthControllerSessionLogoutTest`: `3/3`
  - Compiled `500` main Java files + `61` test Java files under JDK 21.
- **Checks Not Run / Scope Limits:**
  - `tools/TranslateFiles` (`client/apps/tool-translate-files`, `backend/translate-nllb/`, golden `alankar` and Gujarati tests) lives in `/Users/ayaz/Acklet 3`, outside `/Users/ayaz/Acklet 2`, and was neither modified nor executed here.
  - Full Playwright browser/screen-reader E2E and remaining untouched backend test classes were not executed after merge.
  - `origin/develop`'s pre-merge test run (`73f56fc`) was not executed separately prior to merge.

---

## 11. Deferred & Open Items
- **Translate Files (`Acklet 3`):** Merge `origin/develop` into `/Users/ayaz/Acklet 3` (`tools/TranslateFiles` `ccf5234`) separately if desired, preserving pipeline/OCR/layout verifier rules and re-running golden `alankar` + Gujarati tests.
- **`"translation other"`:** Deferred pending explicit scope definition.
- **OneDrive Export:** `CloudOneDriveService` on `origin/develop` supports import (`openImportPicker`) only; `openExportModal` is currently limited to Google Drive and Dropbox.
- **Caddy `tool.acklet.com` Redirect (optional):** Repo standard is `tools.acklet.com` (`ADR-009`); if external links use singular `tool.acklet.com`, add a 301 rule in `infra/Caddyfile.prod`.
- **Git Working Tree:** Changes remain uncommitted and unpushed directly on `tools/Watermark&BGRemover` (`MERGE_HEAD` = `73f56fc`; temporary branch `merge/develop-into-wm-bg-remover` deleted).
