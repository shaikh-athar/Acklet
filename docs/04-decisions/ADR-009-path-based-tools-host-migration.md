---
title: "ADR-009: Migrate Tools from Per-Tool Subdomains to Single Path-Based Host (tools.acklet.com)"
type: decision
status: in-progress
created: 2026-12-11
last_updated: 2026-12-11
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/decisions-moc]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]"
depends_on:
  - "[[03-modules/subdomain-routing]]"
tags: [acklet, decision, adr, routing, seo, redirects, migration]
---

# ADR-009: Migrate Tools from Per-Tool Subdomains to Single Path-Based Host (`tools.acklet.com`)

## 1. Basic Information
- **Decision Status:** Accepted (implementation in progress).
- **Context & Summary:** Acklet previously served each standalone tool on its own subdomain (`https://<toolname>.acklet.com` / `http://<toolname>.localhost:4200`) while hosting Audio Trimmer and Audio Converter on the portal origin (`acklet.com/audio-*`). This fragments cookies/localStorage, requires wildcard TLS/DNS maintenance per tool, and splits SEO authority. We are migrating all active tools onto a single path-based tools host: `https://tools.acklet.com/<toolname>` (`http://tools.localhost:4200/<toolname>` locally), with nested sub-tools under `/<suite>/<tool>` (e.g., `/color-studio/color-picker`, `/device-studio/webcam`) and permanent 301 redirects from all legacy subdomains.

## 2. Step 1 Audit Inventory (Pre-Migration Baseline)
1. **Frontend URL Builders & Host Dispatch (`client/`):**
   - `client/packages/shared/src/subdomain.util.ts` & `subdomain.util.spec.ts` (`getToolUrl`, `getToolsHubUrl`, `getPortalUrl`, `isToolsHubHostname`, `extractToolSlugFromHostname`, `SAME_ORIGIN_ROUTE_TOOLS`).
   - `client/src/app/core/utils/subdomain.util.ts` (`buildToolSubdomainUrl`, `getToolSlugFromHostname` using `hostname.split('.')`).
   - `client/src/main.ts` (bootstrap dispatch checking `isToolsHubHostname`, `extractToolSlugFromHostname`, `?tool=`, and fallback paths).
   - `client/src/app/app.routes.ts` & `client/src/app/pages/tools-redirect/tools-redirect.ts` (`/tools/**` redirect to `getToolsHubUrl()`).
   - `client/packages/tool-registry/src/` (`models.ts`, `tools.manifest.ts`, 18 manifest files under `manifests/`).
   - `client/packages/tool-shell/src/` (18 components/services calling `getToolUrl`, `getToolsHubUrl`, `getPortalUrl`; `sidebar-state.service.ts` cookie domain `.acklet.com` / `.localhost`).
   - Portal components: `tool-card.ts`, `navbar.ts`, `footer.ts`, `category-card.ts`, `home.ts`, `tool-manage.ts`, `tools.service.ts`, `tools.data.ts`.
   - Individual tool apps (`client/apps/`): `tools-hub/src/main.ts`, `tool-color-studio` (`color-studio.routes.ts`, `color-state.service.ts`, `color-studio-header.component.ts`, `color-studio-landing.component.ts`), `tool-device-studio` (`device-studio.routes.ts`, `device-studio-landing.component.ts`, 7 module components), `tool-audio-trimmer` & `tool-audio-converter` (`routes.ts`, `app.component.ts`), `tool-online-clipboard` (`clipboard.component.ts`), `tool-urlshortener` (`url-shortener.component.ts`, `shortener.service.ts`, `shortener-security.service.ts`, `environments/`), `tool-barcode-generator` (`app.component.ts`, `format-picker.component.ts`, `environments/`), `tool-qr-generator` (`landing-viewer.component.ts`, `notes-viewer.component.ts`, `qr-notes.service.ts`, `smart-link.service.ts`), `tool-pdf` (`app.component.ts`), `tool-file-converter` (`app.component.ts`), `tool-temp-email` (`temp-email-api.service.ts`).
2. **Backend, Auth, Cookies, CORS & CSP (`server/acklet/`):**
   - `SecurityConfig.java` (`connect-src`, `corsConfigurationSource`).
   - `AuthController.java` (`acklet_refresh_token` `ResponseCookie`), `AuthService.java`, `JwtTokenProvider.java` (`ISSUER`).
   - `application.properties`, `application-prod.yaml`, `TempCodeProperties.java`, `QrProperties.java`, `QrLinkProperties.java`, `ShortenerProperties.java`.
   - `PublishDraftService.java` & `ToolExecutionController.java` (`*.acklet.app` placeholder metadata), `V51__add_tools_runtime_and_subdomain_fields.sql`.
3. **Gateway, Proxy, Infra, SEO & Docs:**
   - `Caddyfile` (`:3000` dev proxy), `client/proxy.conf.json`, `client/angular.json` (`allowedHosts`), `.env.example`.
   - `client/apps/tool-image-compressor/src/index.html` (`canonical`, `og:url`, JSON-LD), `client/src/app/core/services/seo.service.ts` (`acklet.io` fallback). No `sitemap.xml` or `robots.txt` existed in `client/public/`.
   - Docs under `docs/02-features/`, `docs/03-modules/`, `docs/04-decisions/`, `README.md`, and `.agents/rules/tools-ui.md`.

## 3. Architectural Decisions
- **Single Source of Truth (`client/packages/shared/src/tools.config.ts`):** Central registry mapping every active tool (excluding disabled AirVault unless `airvaultEnabled` is turned on) to its canonical lowercase-hyphenated slug, route path, title, category, status, aliases, and nested sub-tool paths.
- **Canonical Hyphenated Slugs:** Standardize canonical slugs (`qr-generator`, `url-shortener`, `barcode-generator`, `color-studio`, `device-studio`, `image-compressor`, etc.) while keeping legacy unhyphenated keys (`qr`, `urlshortener`, `colorstudio`, `devicestudio`, `imagecompressor`, `barcode`) as aliases in `TOOL_REGISTRY` and redirecting legacy subdomains/paths via 301s and client router redirects.
- **Unified Audio Origin:** Host `audio-trimmer` and `audio-converter` on `https://tools.acklet.com/audio-trimmer` and `https://tools.acklet.com/audio-converter` (same `tools.acklet.com` origin, preserving in-memory `AudioFileStoreService` handoffs).

## 4. What We Have Done
- `2026-12-11` (`5f9e781`) — Completed Step 1 repository-wide audit and formalized migration architecture in `ADR-009`.
- `2026-12-11` (`59ec40b`) — Created single-source config `client/packages/shared/src/tools.config.ts`, standardized 6 unhyphenated canonical slugs in `@acklet/tool-registry`, removed `subdomain:` from manifests, updated Color Studio `subItems` paths, and aligned mock/manifest specs.
- `2026-12-11` (`fc91e71`) — Replaced subdomain dispatch with path-based routing (`resolveToolSlugFromPath`, `getToolUrl` -> `https://tools.acklet.com/<slug>`), added client-side legacy subdomain fallback redirect + unknown subdomain 404 in `client/src/main.ts` and `ToolsRedirectComponent`, converted internal sub-tool navigation across `@acklet/tool-shell`, Color Studio, Device Studio, Barcode, QR, URL Shortener, PDF, Audio, Online Clipboard, and File Converter, and verified `tsc -b --noEmit`.
- `2026-12-11` (`af2ae17`) — Updated dev `Caddyfile` (`:3000`) and created `infra/Caddyfile.prod` with `tools.acklet.com`, HTTP `301` redirects from every `<tool>.acklet.com` and legacy alias preserving paths and query strings, `/airvault*` 404, and catch-all `*.acklet.com` 404.
- `2026-12-11` (`5d695a7`) — Updated Spring `SecurityConfig` CSP `connect-src`, configurable cookie domain/secure flags (`COOKIE_DOMAIN`, `COOKIE_SECURE`) in `AuthController`, CORS allowed origins, backend tool base URL properties (`ShortenerProperties`, `QrProperties`, `TempCodeProperties`), `PublishDraftService`, `ToolExecutionController`, and `.env.example`.
- `2026-12-11` (`334743a`) — Created `scripts/generate-sitemap.mjs`, generated `client/public/sitemap.xml` (39 active URLs; AirVault excluded) and `client/public/robots.txt`, and updated `<link rel="canonical">` and `<meta property="og:url">` in `ToolLayoutComponent` and `SeoService`.
- `2026-12-11` (`dd4c686`) — Updated and ran `subdomain.util.spec.ts`, `pdf-pages.spec.ts`, and `tool-file-converter/app.component.spec.ts` plus client/backend build & verification checks.

## 5. Deliverables

### 5.1 Changed Files Grouped by Category
- **Single Source Config & Tool Registry:** `client/packages/shared/src/tools.config.ts`, `client/packages/shared/src/index.ts`, `client/packages/tool-registry/src/manifests/*.ts` (17 manifest files), `client/packages/tool-registry/src/tools.manifest.ts`, `client/src/app/core/mock-data/tools.data.ts`.
- **Frontend Routing & Shared Subpath Navigation:** `client/packages/shared/src/subdomain.util.ts`, `client/src/app/core/utils/subdomain.util.ts`, `client/src/main.ts`, `client/src/app/app.routes.ts`, `client/src/app/pages/tools-redirect/tools-redirect.ts`, `client/src/app/pages/workspace/tools/tool-manage/tool-manage.ts`, `client/apps/tools-hub/src/main.ts`, `client/packages/tool-shell/src/components/{explore-drawer,sidebar/ts-tool-list,tool-layout,tool-navbar}/`, `client/packages/tool-shell/src/services/tool-theme.service.ts`.
- **Tool Apps Path & Environment Updates:** `client/apps/tool-audio-converter/src/app/app.component.ts`, `client/apps/tool-audio-trimmer/src/app/app.component.ts`, `client/apps/tool-barcode-generator/src/{app/app.component.ts,components/format-picker/format-picker.component.ts,environments/environment*.ts}`, `client/apps/tool-color-studio/src/{app/app.component.ts,app/color-studio.routes.ts,components/landing/color-studio-landing.component.ts,components/layout/color-studio-header.component.ts,services/color-state.service.ts}`, `client/apps/tool-device-studio/src/{app/app.component.ts,app/device-studio.routes.ts,components/**/*}`, `client/apps/tool-file-converter/src/app/app.component.ts`, `client/apps/tool-online-clipboard/src/clipboard.component.ts`, `client/apps/tool-pdf/src/app/app.component.ts`, `client/apps/tool-qr-generator/src/{components/landing-viewer/landing-viewer.component.ts,components/notes-viewer/notes-viewer.component.ts,services/qr-notes.service.ts}`, `client/apps/tool-urlshortener/src/{components/url-shortener.component.ts,services/shortener*.ts,environments/environment*.ts}`.
- **Reverse Proxy & Infrastructure:** `Caddyfile`, `infra/Caddyfile.prod`.
- **Backend Security, Cookies, CORS & Base URLs:** `server/acklet/src/main/java/com/code/acklet/{auth/controller/AuthController.java,publisher/service/PublishDraftService.java,shared/security/SecurityConfig.java,tool/controller/ToolExecutionController.java,tool/tools/barcode/config/TempCodeProperties.java,tool/tools/qr/config/QrProperties.java,tool/tools/shortener/config/ShortenerProperties.java}`, `server/acklet/src/main/resources/{application.properties,application-prod.yaml}`, `.env.example`.
- **SEO & Metadata:** `scripts/generate-sitemap.mjs`, `client/public/sitemap.xml`, `client/public/robots.txt`, `client/apps/tool-image-compressor/src/index.html`, `client/packages/tool-shell/src/components/tool-layout/tool-layout.component.ts`, `client/src/app/core/services/seo.service.ts`.
- **Tests:** `client/packages/shared/src/subdomain.util.spec.ts`, `client/src/app/app.routes.spec.ts`, `client/apps/tool-color-studio/src/app/color-studio.routes.spec.ts`, `client/apps/tool-urlshortener/src/app/app.component.spec.ts`, `client/apps/tool-image-compressor/src/app/app.component.spec.ts`, `client/apps/tool-file-converter/src/app/app.component.spec.ts`, `client/apps/tool-pdf/src/pdf-pages.spec.ts`.
- **Documentation:** `docs/04-decisions/ADR-009-path-based-tools-host-migration.md`, `docs/04-decisions/ADR-001-subdomain-routing-and-same-origin-audio.md`, `docs/00-index/decisions-moc.md`, `docs/03-modules/{subdomain-routing,acklet-portal,backend-core}.md`, `docs/07-operations/setup-and-local-dev.md`, `docs/05-changelog/CHANGELOG.md`, `README.md`.

### 5.2 Old URL -> New URL Mapping (Production & Local)
Local dev uses `http://<legacy-slug>.localhost:4200` -> `http://tools.localhost:4200/<slug>` (and `:3000` via `Caddyfile`).

| Tool / Suite | Old URL | New Canonical URL | Notes / Legacy Aliases Redirected (301) |
|---|---|---|---|
| Tools Hub | `https://tools.acklet.com` | `https://tools.acklet.com/` | Index / hub root |
| Online Clipboard | `https://clipboard.acklet.com` | `https://tools.acklet.com/clipboard` | `/tools/clipboard`, `/tools/app/airvault` |
| QR Code Generator | `https://qr.acklet.com` | `https://tools.acklet.com/qr-generator` | `qr.acklet.com` 301s with `/view/:code`, `/notes/:code` |
| DataLens | `https://datalens.acklet.com` | `https://tools.acklet.com/datalens` | Legacy `/datalens` portal path forwards |
| Barcode Generator | `https://barcode.acklet.com` | `https://tools.acklet.com/barcode-generator` | `barcode.acklet.com` 301s with `/<format>`, `/v/<token>` |
| Color Studio | `https://colorstudio.acklet.com` | `https://tools.acklet.com/color-studio` | `colorstudio.acklet.com` 301s |
| ↳ Color Picker | `https://colorstudio.acklet.com/color-picker` | `https://tools.acklet.com/color-studio/color-picker` | Sub-tool route |
| ↳ Image Extractor | `https://colorstudio.acklet.com/image-extractor` | `https://tools.acklet.com/color-studio/image-extractor` | Sub-tool route |
| ↳ Gradient Generator | `https://colorstudio.acklet.com/gradient-generator` | `https://tools.acklet.com/color-studio/gradient-generator` | Sub-tool route |
| ↳ Contrast Checker | `https://colorstudio.acklet.com/contrast-checker` | `https://tools.acklet.com/color-studio/contrast-checker` | Sub-tool route |
| ↳ Palette Generator | `https://colorstudio.acklet.com/palette-generator` | `https://tools.acklet.com/color-studio/palette-generator` | Sub-tool route |
| ↳ Vision Simulator | `https://colorstudio.acklet.com/vision-simulator` | `https://tools.acklet.com/color-studio/vision-simulator` | Sub-tool route |
| Device Studio | `https://devicestudio.acklet.com` | `https://tools.acklet.com/device-studio` | `devicestudio.acklet.com` 301s |
| ↳ Webcam Test | `https://devicestudio.acklet.com/webcam` | `https://tools.acklet.com/device-studio/webcam` | Sub-tool route |
| ↳ Microphone Test | `https://devicestudio.acklet.com/microphone` | `https://tools.acklet.com/device-studio/microphone` | Sub-tool route |
| ↳ Speaker Test | `https://devicestudio.acklet.com/speaker` | `https://tools.acklet.com/device-studio/speaker` | Sub-tool route |
| ↳ Network Speed Test | `https://devicestudio.acklet.com/speed` | `https://tools.acklet.com/device-studio/speed` | Sub-tool route |
| ↳ IP Checker | `https://devicestudio.acklet.com/ip` | `https://tools.acklet.com/device-studio/ip` | Sub-tool route |
| ↳ Screen Share Test | `https://devicestudio.acklet.com/screen` | `https://tools.acklet.com/device-studio/screen` | Sub-tool route |
| ↳ History & Reports | `https://devicestudio.acklet.com/history` | `https://tools.acklet.com/device-studio/history` | Sub-tool route |
| Temporary Email | `https://temp-email.acklet.com` | `https://tools.acklet.com/temp-email` | Alias `tempmail.acklet.com` 301s |
| URL Shortener | `https://urlshortener.acklet.com` | `https://tools.acklet.com/url-shortener` | `urlshortener.acklet.com`, `short.acklet.com`, `/url-shortener/links` |
| Time Zone Converter | `https://timezone-converter.acklet.com` | `https://tools.acklet.com/timezone-converter` | Alias `timezone.acklet.com` 301s |
| File Converter | `https://file-converter.acklet.com` | `https://tools.acklet.com/file-converter` | Alias `converter.acklet.com` 301s |
| Image Converter | `https://image-converter.acklet.com` | `https://tools.acklet.com/image-converter` | Direct path route |
| Image Compressor | `https://imagecompressor.acklet.com` | `https://tools.acklet.com/image-compressor` | `imagecompressor.acklet.com` 301s |
| Watermark Remover | `https://watermark-remover.acklet.com` | `https://tools.acklet.com/watermark-remover` | Direct path route |
| Passport & ID Photo | `https://passport-photo.acklet.com` | `https://tools.acklet.com/passport-photo` | Direct path route |
| Photo Metadata | `https://photo-metadata.acklet.com` | `https://tools.acklet.com/photo-metadata` | Direct path route |
| PDF Merge | `https://pdf-merge.acklet.com` | `https://tools.acklet.com/pdf-merge` | Same-origin in-memory handoff with Split/Compress |
| PDF Split | `https://pdf-split.acklet.com` | `https://tools.acklet.com/pdf-split` | Same-origin in-memory handoff with Merge/Compress |
| PDF Compress | `https://pdf-compress.acklet.com` | `https://tools.acklet.com/pdf-compress` | Same-origin in-memory handoff with Merge/Split |
| Audio Trimmer | `https://acklet.com/audio-trimmer` (`audio-trimmer.acklet.com`) | `https://tools.acklet.com/audio-trimmer` | `trim-audio.acklet.com`, `audio-trimmer.acklet.com`, portal `/audio-trimmer` forward |
| Audio Converter | `https://acklet.com/audio-converter` (`audio-converter.acklet.com`) | `https://tools.acklet.com/audio-converter` | `audio-converter.acklet.com`, portal `/audio-converter` forward |
| AirVault *(Disabled)* | `https://airvault.acklet.com` / `/tools/app/airvault` | `404` *(disabled)* | Excluded from `TOOLS_CONFIG` & sitemap unless `AIRVAULT_ENABLED=true` |

### 5.3 Short Links & Generated QR Codes Decision
- `ShortLinkService`, `QrLinkService`, and `TempCodeService` compute `shortUrl`, QR landing/notes URLs, and barcode `verifyUrl` dynamically from backend properties (`APP_SHORTENER_BASE_URL`, `QR_PUBLIC_BASE_URL`, `BARCODE_VERIFY_BASE_URL`, `QR_VERIFY_BASE_URL`, `QR_LANDING_BASE_URL`) rather than baking absolute domain URLs into database rows.
- Updating environment defaults immediately emits `https://tools.acklet.com/...` URLs for every link and QR code without requiring a database backfill migration.
- Any previously printed QR codes, external bookmarks, or user-submitted `*.acklet.com` target URLs inside `short_links` remain functional automatically via the edge HTTP `301` redirects configured in `infra/Caddyfile.prod` (preserving paths and query strings).

### 5.4 Manual Infrastructure & External Dashboard Checklist (Owner Action)
1. **DNS:** Confirm `A` / `CNAME` record for `tools.acklet.com` points to your edge/Caddy server. **Keep existing wildcard `*.acklet.com` DNS records in place** until 301 redirects have been live long enough for search re-indexing.
2. **TLS / SSL:** Ensure the reverse-proxy certificate covers `acklet.com`, `tools.acklet.com`, and `*.acklet.com` (needed so HTTPS 301s from legacy subdomains terminate cleanly without certificate warnings).
3. **Production Reverse Proxy:** Deploy `infra/Caddyfile.prod` (or equivalent Ingress/Cloudflare Page/Bulk Redirect rules mirroring its `301` and `404` blocks). Set production env vars (`COOKIE_DOMAIN=.acklet.com`, `COOKIE_SECURE=true`, `APP_SHORTENER_BASE_URL`, `QR_PUBLIC_BASE_URL`, `BARCODE_VERIFY_BASE_URL`, `QR_VERIFY_BASE_URL`, `QR_LANDING_BASE_URL`).
4. **Google OAuth2 & GitHub OAuth Apps:** Add `https://tools.acklet.com` to Authorized JavaScript Origins and update redirect/callback origins in Google Cloud Console and GitHub Developer Settings if tools initiate OAuth flows directly.
5. **SEO / Third-Party Dashboards:** Add/verify the `https://tools.acklet.com` property in Google Search Console and submit `https://tools.acklet.com/sitemap.xml`; update analytics properties (GA4/Plausible), social/directory profile links, and any app-store/bookmark references still pointing to per-tool subdomains.

### 5.5 Verification Summary & Known Limitations
- **TypeScript (`tsc -b --noEmit`):** Passed (`exit 0`).
- **Focused Vitest Suites (8 files, 56 tests):** `subdomain.util.spec.ts` (14), `app.routes.spec.ts` (5), `color-studio.routes.spec.ts` (7), `tool-urlshortener/app.component.spec.ts` (2), `tool-image-compressor/app.component.spec.ts` (4), `tool-file-converter/app.component.spec.ts` (3), `pdf-pages.spec.ts` (20), `domain-lint.spec.ts` (1) -> **56/56 passed**. Additional `tool-device-studio` + `temp-code.service.spec.ts` run -> **56/56 passed**.
- **Full Client Vitest Run:** `219 passed | 3 skipped (AirVault) | 9 failed` (8 pre-existing unrelated spec failures in `passport-photo`, `datalens` `viewChild`, `timezone-converter` uncompiled templates, `src/app/app.spec.ts`, `converter.component.spec.ts`, `motion-token-timing.spec.ts`, `bulk-acceptance.spec.ts`; the 1 regression caught in `tool-file-converter/app.component.spec.ts` was fixed and verified passing).
- **Backend Verification:** `./mvnw test -Dtest=CryptoUtilsTest,JwtTokenProviderTest,AckletApplicationTests -DargLine="-Dnet.bytebuddy.experimental=true"` -> **9/9 passed**; full `node scripts/verify.mjs -C --all` -> 9/10 passed (`ng build acklet-portal` and `ng build tools-hub` passed; pre-existing unrelated failure in `ng build tool-online-clipboard` where initial bundle `2.02 MB` exceeds its `2.00 MB` budget by `23.26 kB`).
- **Live Browser & Caddy HTTP 301 Limitation:** Neither `caddy` nor a Chrome instance with remote debugging enabled (`DevToolsActivePort`) is running in this environment, and `tools.acklet.com` is not yet live in DNS/infra. Live browser verification on `http://tools.localhost:4200`, production `https://tools.acklet.com`, live HTTP `301` status checks, and live login/logout OAuth flows must be verified after enabling Chrome remote debugging or deploying `infra/Caddyfile.prod`.

### 5.6 Rollback Steps
1. **Git / Application Code Revert (reverse commit order on `tools/polishEcosystem`):**
   - Revert documentation/test/SEO/security/proxy/routing/config commits in reverse order (`git revert <docs-commit> dd4c686 334743a 5d695a7 af2ae17 fc91e71 59ec40b`) or reset branch before `5f9e781` if not yet shared (`git reset --hard <airvault-commit>`).
2. **Reverse Proxy & DNS:**
   - Remove `infra/Caddyfile.prod` rules and restore per-subdomain site blocks (`*.acklet.com` serving the Angular SPA directly instead of returning `301` redirects). Keep DNS A/CNAME records intact during rollback so existing subdomain lookups continue resolving immediately.
3. **Environment Variables & OAuth:**
   - Revert `.env` backend base URL overrides (`APP_SHORTENER_BASE_URL`, `QR_*`, `BARCODE_VERIFY_BASE_URL`) to `<tool>.acklet.com` values and re-run deploy/restart. Remove `https://tools.acklet.com` OAuth entries only after confirming traffic has drained back to subdomains.

## 6. What Can We Enhance
- Add a CI check verifying `client/public/sitemap.xml` stays synchronized with `scripts/generate-sitemap.mjs` / `tools.config.ts`.
- Run a post-deploy Playwright/curl smoke suite against `https://tools.acklet.com` and each `<tool>.acklet.com` 301 redirect once DNS/TLS is live.

## 7. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-11 | Created `ADR-009` with Step 1 audit inventory and path-based host architecture | Migrate tools from `<slug>.acklet.com` to `tools.acklet.com/<slug>` | `docs/04-decisions/ADR-009-path-based-tools-host-migration.md` | Delete `docs/04-decisions/ADR-009-path-based-tools-host-migration.md` |
| 2026-12-11 | Completed `ADR-009` deliverables: grouped changed files, full URL mapping table, short-link/QR rationale, manual infra/OAuth checklist, verification summary, and rollback steps | Complete path-based tools host migration documentation | `docs/04-decisions/ADR-009-path-based-tools-host-migration.md` | Revert `docs/04-decisions/ADR-009-path-based-tools-host-migration.md` via `git revert` |
