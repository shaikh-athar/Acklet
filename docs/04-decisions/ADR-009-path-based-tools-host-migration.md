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
- `2026-12-11` — Completed Step 1 repository-wide audit and formalized migration architecture in `ADR-009`.

## 5. What Remains
- Execute single-source config, path routing, proxy 301s, auth/CORS/CSP, SEO (`sitemap.xml`/`robots.txt`), and end-to-end verification.

## 6. What We Need To Do
- Record final URL mapping table, short-link/QR strategy, manual external updates, and rollback steps after verification.

## 7. What Can We Enhance
- Add automated CI validation verifying `sitemap.xml` stays synchronized with `tools.config.ts`.

## 8. Future Plans
- Retire legacy subdomain DNS records and per-subdomain proxy redirects once search engine re-indexing completes.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-11 | Created `ADR-009` with Step 1 audit inventory and path-based host architecture | Migrate tools from `<slug>.acklet.com` to `tools.acklet.com/<slug>` | `docs/04-decisions/ADR-009-path-based-tools-host-migration.md` | Delete `docs/04-decisions/ADR-009-path-based-tools-host-migration.md` |
