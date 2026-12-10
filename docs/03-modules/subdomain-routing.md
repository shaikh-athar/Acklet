---
title: "Acklet Subdomain Routing & Host Dispatch"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/audio-shared-lib]]"
  - "[[07-operations/setup-and-local-dev]]"
depends_on:
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags: [module, routing, subdomains, dns, angular, shared]
---

# Acklet Subdomain Routing & Host Dispatch

## 1. Basic Information
- **Summary:** Hostname- and path-based dispatch layer routing each standalone Acklet tool to its dedicated subdomain (`https://<slug>.acklet.com` / `http://<slug>.localhost:4200`), Tools Hub (`tools.acklet.com`), or same-origin portal route.
- **Purpose:** Isolates tool runtime origins, SEO metadata, and application bundles while supporting zero-config local development over RFC 6761 `*.localhost`.
- **Scope:** Covers `@acklet/shared` subdomain utilities, `client/src/main.ts` bootstrap dispatch, `RESERVED_SUBDOMAINS`, wildcard DNS/TLS setup, and same-origin exceptions (`audio-trimmer`, `audio-converter`).
- **Entry Point / URL:** Production `https://<slug>.acklet.com` and `https://tools.acklet.com`; local `http://<slug>.localhost:4200` and `http://tools.localhost:4200`; indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `subdomain-routing`
  - `surface:` `shared`
  - `execution_mode:` `browser`
  - `code_roots:` [subdomain.util.ts](../../client/packages/shared/src/subdomain.util.ts), [main.ts](../../client/src/main.ts), [app.routes.ts](../../client/src/app/app.routes.ts)
- **Architecture & Component Map:**
  - **URL Builders (`@acklet/shared`):**
    - `getPortalUrl(config?)` -> `https://acklet.com` (prod) / `http://localhost:4200` (local).
    - `getToolsHubUrl(categorySlug?, config?)` -> `https://tools.acklet.com` / `http://tools.localhost:4200` with optional `?category=`.
    - `getToolUrl(slug, config?)` -> rejects `RESERVED_SUBDOMAINS`; returns same-origin portal URL (`https://acklet.com/<slug>`) for `SAME_ORIGIN_ROUTE_TOOLS` (`audio-trimmer`, `trim-audio`, `audio-converter`), otherwise `https://<slug>.acklet.com` or `http://<slug>.localhost:4200`.
    - `isToolsHubHostname(hostname?)` & `extractToolSlugFromHostname(hostname?)` -> resolves tool slug from `window.location.hostname`.
  - **Bootstrap Dispatch ([main.ts](../../client/src/main.ts)):**
    - Evaluates `extractToolSlugFromHostname(hostname)`, `?tool=<slug>` query param (`validQueryTools`), and fallback path matchers (e.g. `/qr`, `/tools/clipboard`, `/convert`, `/audio-trimmer`) to lazy-bootstrap the exact standalone tool `AppComponent` or `tools-hub`, falling back to `acklet-portal` (`App`).
  - **Same-Origin Exception ([[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]):**
    - `audio-trimmer`, `trim-audio`, and `audio-converter` intentionally share the portal origin so in-memory `File`/`AudioBuffer` handoffs (`AudioFileStoreService`) never cross origins or touch persistent storage.
- **Interfaces, APIs & Data Model:**
  - `RESERVED_SUBDOMAINS`: `tools`, `www`, `api`, `app`, `admin`, `static`, `cdn`, `assets`, `mail`, `dev`.
  - **Local `*.localhost` Resolution:** Modern browsers resolve `*.localhost` to `127.0.0.1` without `/etc/hosts` edits. Run `ng serve` (via [Caddyfile](../../Caddyfile) on `:3000` or direct `:4200`) and visit `http://<slug>.localhost:4200`.
  - **Production DNS & TLS:** `A @ -> <EDGE_IP>` and `CNAME * -> acklet.com` with wildcard TLS covering `acklet.com` and `*.acklet.com`.
  - **Backend Persistence:** `V51__add_tools_runtime_and_subdomain_fields.sql` adds runtime and subdomain metadata to the catalog schema.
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
