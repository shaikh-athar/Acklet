---
title: "Acklet Subdomain Routing & Host Dispatch"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-12
owner: "Acklet Platform Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/audio-shared-lib]]"
  - "[[07-operations/setup-and-local-dev]]"
depends_on:
  - "[[04-decisions/ADR-009-path-based-tools-host-migration]]"
tags: [module, routing, tools-host, dns, angular, shared]
---

# Acklet Path-Based Tools Host & Redirect Routing

## 1. Basic Information
- **Summary:** Single-source config (`tools.config.ts`) and path-based dispatch layer routing every Acklet tool to `https://tools.acklet.com/<toolname>` (`http://tools.localhost:4200/<toolname>` locally), with permanent `301` redirects from legacy per-tool subdomains and `404` on unknown hosts or disabled AirVault.
- **Purpose:** Consolidates origins, cookies, CORS, CSP, and SEO (`sitemap.xml`, `robots.txt`, canonical/OG URLs) onto `tools.acklet.com` while preserving in-memory audio and PDF suite handoffs on the same origin.
- **Scope:** Covers `client/packages/shared/src/{tools.config.ts,subdomain.util.ts}`, `client/src/main.ts`, `client/src/app/app.routes.ts`, `ToolsRedirectComponent`, `Caddyfile`, and `infra/Caddyfile.prod`.
- **Entry Point / URL:** Production `https://tools.acklet.com/<slug>` (Tools Hub at `https://tools.acklet.com/`); local `http://tools.localhost:4200/<slug>` (or Caddy `:3000`); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `subdomain-routing`
  - `surface:` `shared`
  - `execution_mode:` `browser`
  - `code_roots:` [tools.config.ts](../../client/packages/shared/src/tools.config.ts), [subdomain.util.ts](../../client/packages/shared/src/subdomain.util.ts), [main.ts](../../client/src/main.ts), [app.routes.ts](../../client/src/app/app.routes.ts), [Caddyfile](../../Caddyfile), [Caddyfile.prod](../../infra/Caddyfile.prod)
- **Architecture & Component Map:**
  - **Single Source Config ([tools.config.ts](../../client/packages/shared/src/tools.config.ts)):**
    - `TOOLS_CONFIG`: canonical slug, `/<slug>` route, title, category, aliases, sub-tool paths (Color Studio & Device Studio), and status (`active` vs disabled AirVault).
  - **URL Builders ([subdomain.util.ts](../../client/packages/shared/src/subdomain.util.ts)):**
    - `getPortalUrl(config?)` -> `https://acklet.com` (prod) / `http://localhost:4200` (local).
    - `getToolsHubUrl(categorySlug?, config?)` -> `https://tools.acklet.com` / `http://tools.localhost:4200` with optional `?category=`.
    - `getToolUrl(slug, config?)` -> resolves canonical hyphenated slug via `getCanonicalToolSlug()`, rejects `RESERVED_SUBDOMAINS`, and returns `https://tools.acklet.com/<slug>` (prod) or `http://tools.localhost:4200/<slug>` (local).
    - `resolveToolSlugFromPath(pathname?)`, `buildLegacySubdomainRedirectUrl(...)`, and `isUnknownToolSubdomain(...)`. `extractToolSlugFromHostname()` now returns `null` for `tools.*` path-based dispatch.
  - **Bootstrap Dispatch ([main.ts](../../client/src/main.ts)):**
    - Legacy tool subdomains redirect client-side via `buildLegacySubdomainRedirectUrl()`; unknown subdomains render `NotFoundComponent` (404); `tools.*` dispatches `/<slug>` (plus `/<suite>/<subtool>`) or Tools Hub (`/`), returning 404 for unknown paths or disabled `/airvault`.
  - **HTTP `301` Edge Redirects ([Caddyfile.prod](../../infra/Caddyfile.prod) & [Caddyfile](../../Caddyfile)):**
    - Every legacy `<tool>.acklet.com` and alias (`qr`, `urlshortener`, `short`, `colorstudio`, `devicestudio`, `imagecompressor`, `barcode`, `converter`, `tempmail`, `timezone`, `trim-audio`, etc.) issues a `301` redirect to `tools.acklet.com/<canonical-slug>{uri}` preserving path + query string; `*.acklet.com` catch-all returns `404`.
- **Interfaces, APIs & Data Model:**
  - `RESERVED_SUBDOMAINS`: `tools`, `www`, `api`, `app`, `admin`, `static`, `cdn`, `assets`, `mail`, `dev`.
  - **Local Resolution:** Browsers resolve `tools.localhost` -> `127.0.0.1` via RFC 6761 without `/etc/hosts` edits. Run `npm start` (`:4200`) or Caddy (`:3000`) and visit `http://tools.localhost:4200/<slug>`.
  - **Production DNS & TLS:** `tools.acklet.com` points to edge proxy; wildcard cert covers `acklet.com`, `tools.acklet.com`, and `*.acklet.com` for `301` termination.
  - **Same-Origin Suites:** Audio Trimmer/Converter and PDF Merge/Split/Compress all run on `tools.acklet.com` so in-memory `File`/`Uint8Array` handoffs remain same-origin.
- **Dependencies & Licensing:**
  - Pure TypeScript module inside `@acklet/shared` with Vitest unit tests (`subdomain.util.spec.ts`); zero external runtime dependencies.
- **Design System, Accessibility & Responsive Constraints:**
  - Root sidebar pinned state cookie (`acklet_sidebar_pinned`) scopes to `.acklet.com` / `.localhost` via `resolveCookieDomain()` so preferences follow users across tool subdomains.
  - Unknown routes or unregistered slugs render a clean 404 fallback in `app.routes.ts`.
- **Security, Privacy & Performance:**
  - `getToolUrl()` throws if passed a reserved subdomain, preventing accidental routing onto `api`, `admin`, or `auth` hosts.
  - CORS rules in Spring Security allow Acklet origin patterns (`*.acklet.com`, `*.localhost:4200`).
  - Verified by `npm test` (`subdomain.util.spec.ts`) and `node scripts/verify.mjs -A`.

## 3. Goals
- Provide clean, predictable subdomain URLs (`<slug>.acklet.com`) for all standalone tools without per-tool server rewrites.
- Support frictionless local multi-subdomain testing on `*.localhost:4200` and `?tool=<slug>` fallbacks.
- Preserve same-origin memory sharing for tightly coupled tool suites like Audio Trimmer and Audio Converter.

## 4. What We Have Done
- `2026-10-20` — Replaced legacy `/tools/app/:id` architecture with wildcard subdomain routing (`subdomain.util.ts`) and `main.ts` host/path dispatch.
- `2026-11-10` — Added `SAME_ORIGIN_ROUTE_TOOLS` exception for `audio-trimmer` and `audio-converter` per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
- `2026-12-09` — Migrated and updated doc to reflect `client/packages/shared/src/subdomain.util.ts` and `main.ts` dispatch.
- `2026-12-11` — Migrated all tools from per-tool subdomains to `https://tools.acklet.com/<toolname>` (`tools.config.ts`, path-based `main.ts` dispatch, `Caddyfile.prod` 301s, unknown subdomain 404, `sitemap.xml`, `robots.txt`) per [[04-decisions/ADR-009-path-based-tools-host-migration]].
- `2026-12-12` — Extended path dispatch in `client/src/main.ts` and `infra/Caddyfile.prod` (`try_files {path} {path}/index.html /index.html`) for operation pages (`/<tool-slug>/<operation-slug>`) with unknown-operation redirect to `/<tool-slug>` and prerender HTML serving ([[07-operations/operation-pages]]).

## 5. What Remains
- Align manifest subdomain edge case (`image-compressor` uses `subdomain: 'imagecompressor'` without hyphen) or document alias redirects in edge ingress.
- Clean up duplicate legacy `client/src/app/core/utils/subdomain.util.ts` if no portal component still depends on it separately from `@acklet/shared`.

## 6. What We Need To Do
- Audit `client/src/app/core/utils/subdomain.util.ts` vs `client/packages/shared/src/subdomain.util.ts` to eliminate drift.
- Add edge smoke tests verifying `tools.localhost:4200` and `<slug>.localhost:4200` bootstrap paths.

## 7. What Can We Enhance
- Auto-generate `validQueryTools` and path matchers in `client/src/main.ts` from `@acklet/tool-registry` metadata to avoid manual sync.

## 8. Future Plans
- Support custom publisher tool subdomains backed by `V51` runtime configuration.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template; documented `@acklet/shared/subdomain.util.ts`, `main.ts` dispatch, `RESERVED_SUBDOMAINS`, and same-origin audio exception | Phase 2 vault migration and ADR-001 alignment | `docs/03-modules/subdomain-routing.md` | Restore from `git checkout HEAD -- docs/` |
| 2026-12-11 | Migrated module doc from per-tool subdomains to path-based `tools.acklet.com/<slug>` host, `tools.config.ts`, 301 edge redirects, and unknown subdomain 404 | Single path-based tools host migration ([[04-decisions/ADR-009-path-based-tools-host-migration]]) | `client/packages/shared/src/{tools.config.ts,subdomain.util.ts}`, `client/src/{main.ts,app/app.routes.ts}`, `Caddyfile`, `infra/Caddyfile.prod`, `docs/03-modules/subdomain-routing.md` | Revert path-based routing commits listed in `ADR-009` |
| 2026-12-12 | Documented `/<tool-slug>/<operation-slug>` dispatch, unknown-operation redirect fallback, and Caddy prerender `try_files` rule | Operation pages Phase 1 routing & prerender ([[07-operations/operation-pages]]) | `client/packages/shared/src/operations.config.ts`, `client/src/main.ts`, `infra/Caddyfile.prod`, `docs/03-modules/subdomain-routing.md` | Revert `operations.config.ts`, `main.ts`, and `Caddyfile.prod` operation routing changes |
