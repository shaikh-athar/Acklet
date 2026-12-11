---
title: "ADR-001: Subdomain Routing and Same-Origin Audio Exception"
type: decision
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[02-features/audio-tools/README]]"
depends_on:
  - "[[04-decisions/README]]"
tags:
  - acklet
  - decision
  - adr
  - routing
  - subdomain
---

# ADR-001: Subdomain Routing and Same-Origin Audio Exception

## 1. Basic Information
- **Decision Status:** Superseded for host topology by [[04-decisions/ADR-009-path-based-tools-host-migration]] (same-origin audio sharing constraint preserved on `tools.acklet.com`).
- **Context & Summary:** Acklet initially served standalone tools under portal path `/tools/app/:id` (`StandaloneToolSandboxComponent`), coupling tools to the portal origin and complicating deep links/SEO. We migrated tools to dedicated subdomains (`https://<slug>.acklet.com`, local `http://<slug>.localhost:4200`), with an explicit same-origin portal route exception for `audio-trimmer` and `audio-converter` (later consolidated onto `https://tools.acklet.com/<slug>` in `ADR-009`).
- **Scope:** `shared` (`subdomain.util.ts`), `tools` (`client/apps/tool-*`), and `acklet` (`client/src/main.ts`, `client/src/app/app.routes.ts`).

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — Subdomain Routing + Same-Origin Audio Exception):* Resolve tool slugs via `extractToolSlugFromHostname()` in `subdomain.util.ts` (`https://<slug>.acklet.com`) while keeping `audio-trimmer` (`trim-audio`) and `audio-converter` in `SAME_ORIGIN_ROUTE_TOOLS` on `https://acklet.com/<slug>`. Pros: clean isolation, memorable URLs, reserved subdomain protection (`RESERVED_SUBDOMAINS`), and zero-storage in-memory audio handoffs (`AudioFileStoreService`) that never cross browser origins. Cons: requires wildcard DNS/TLS (`*.acklet.com`) and explicit `SAME_ORIGIN_ROUTE_TOOLS` mapping.
  2. *Option B (Rejected — Portal Path `/tools/app/:id` Only):* Keep all tools under `acklet.com/tools/app/:id`. Rejected because it couples tool origins, cookies, and CSP/sandbox rules to the main portal and produces less clear URLs.
  3. *Option C (Rejected — Subdomains for Audio Tools Too):* Host `audio-trimmer.acklet.com` and `audio-converter.acklet.com` separately. Rejected because cross-origin browser navigation cannot share in-memory `AudioFileStoreService` buffers without touching disk/network storage or fragile `postMessage` bridges.
- **Consequences & Trade-offs:**
  - `getToolUrl(slug)` automatically emits `https://<slug>.acklet.com` for standard tools (and `imagecompressor` for `image-compressor`), `https://tools.acklet.com` for Tools Hub, and `https://acklet.com/audio-trimmer` or `/audio-converter` for Audio Suite tools.
  - Legacy `standalone-tool-architecture.md` (`/tools/app/:id`) is archived in `08-archive/platform/standalone-tool-architecture.md` and superseded by [[03-modules/subdomain-routing]].
- **Code & Config Affected:**
  - [client/packages/shared/src/subdomain.util.ts](../../client/packages/shared/src/subdomain.util.ts)
  - [client/src/main.ts](../../client/src/main.ts)
  - [client/src/app/app.routes.ts](../../client/src/app/app.routes.ts)

## 3. Goals
- Provide clean, isolated subdomain URLs for standalone tools while keeping Audio Trimmer <-> Audio Converter handoffs 100% in-memory on the same origin.

## 4. What We Have Done
- `2026-10-20` — Rolled out subdomain routing and `subdomain.util.ts`.
- `2026-11-18` — Added `SAME_ORIGIN_ROUTE_TOOLS` exception for `audio-trimmer`, `trim-audio`, and `audio-converter` in `subdomain.util.ts` and Audio Suite bootstrap in `client/src/main.ts`.
- `2026-12-09` — Formalized decision as `ADR-001` and archived superseded `standalone-tool-architecture.md`.

## 5. What Remains
- Retire remaining legacy `/tools/app/:id` route fallback in `app.routes.ts` once analytics confirm zero residual bookmarks.

## 6. What We Need To Do
- Keep `RESERVED_SUBDOMAINS` in `subdomain.util.ts` synchronized with infrastructure DNS records (`tools`, `www`, `api`, `app`, `admin`, `static`, `cdn`, `assets`, `mail`, `dev`).

## 7. What Can We Enhance
- Add automated unit tests verifying `getToolUrl()` for all 20 `TOOL_REGISTRY` IDs and `SAME_ORIGIN_ROUTE_TOOLS` entries.

## 8. Future Plans
- Revisit same-origin exception only if browsers standardize zero-copy cross-origin Origin Private File System sharing with user-transparent UX (not currently needed).

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `ADR-001` documenting subdomain routing & same-origin audio exception | Phase 2/3 architecture decision log | `docs/04-decisions/ADR-001-subdomain-routing-and-same-origin-audio.md` | Archive ADR and restore prior routing doc |
| 2026-12-11 | Marked host topology superseded by `ADR-009` (`tools.acklet.com/<slug>`) | Path-based tools host migration ([[04-decisions/ADR-009-path-based-tools-host-migration]]) | `docs/04-decisions/ADR-001-subdomain-routing-and-same-origin-audio.md` | Revert commit updating `ADR-001` |
