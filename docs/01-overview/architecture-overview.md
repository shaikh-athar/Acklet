---
title: "Acklet Architecture Overview"
type: overview
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/README]]"
  - "[[00-index/modules-moc]]"
  - "[[00-index/decisions-moc]]"
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/backend-file-converter-workers]]"
  - "[[03-modules/design-system]]"
depends_on:
  - "[[01-overview/engineering-principles]]"
  - "[[01-overview/tech-stack]]"
tags:
  - acklet
  - overview
  - architecture
  - monorepo
---

# Acklet Architecture Overview

## 1. Basic Information
- **Summary:** High-level system architecture of the Acklet monorepo—covering the Angular portal, standalone tool apps, shared workspace packages, subdomain/same-origin routing, Spring Boot modular monolith, and async file conversion infrastructure.
- **Purpose:** Connects platform philosophy ([[01-overview/engineering-principles]]) and runtime versions ([[01-overview/tech-stack]]) to concrete module boundaries ([[00-index/modules-moc]]) and architectural decisions ([[00-index/decisions-moc]]).
- **Scope:** End-to-end monorepo topology, surface isolation, routing dispatch, and backend persistence/queue architecture. Detailed module specs live in `03-modules/*`.
- **Entry Point / URL:** Root vault [[00-index/README]] and [client/src/main.ts](../../client/src/main.ts).

## 2. Advanced Information
- **Monorepo Surface Topology:**
  ```text
  Acklet/
  ├── client/
  │   ├── src/                    # acklet-portal (root Angular project: home, auth, community, blog, /workspace)
  │   ├── apps/
  │   │   ├── tools-hub/          # Tools Hub launcher (tools.acklet.com)
  │   │   └── tool-*/ (17 apps)   # Standalone tool apps serving 20 live TOOL_REGISTRY IDs
  │   └── packages/ (4 libs)      # @acklet/tool-shell, @acklet/tool-registry, @acklet/shared, @acklet/audio
  ├── server/acklet/              # Spring Boot 3.4.1 modular monolith (20 com.code.acklet.* packages, Flyway V1..V59)
  ├── backend/file-converter/     # RabbitMQ conversion queue consumers & document generators
  ├── scripts/                    # verify.mjs, check-surface-scope.mjs, check-shell-isolation.mjs, check-glass.mjs
  └── tests/                      # Python E2E suite (run_e2e.py + corpus/)
  ```
- **Four Isolated Surfaces:**
  1. `tools`: `client/apps/tools-hub/`, `client/apps/tool-*/`, `client/packages/tool-shell/` ([[03-modules/tool-shell-and-registry]])
  2. `acklet`: `client/src/` portal, community, blog, auth, `/workspace` ([[03-modules/acklet-portal]])
  3. `shared`: `client/packages/shared/`, `client/packages/tool-registry/`, `client/packages/audio/` ([[03-modules/audio-shared-lib]])
  4. `meta`: `scripts/`, `.agents/`, `docs/`, infra configs
- **Host & Subdomain Dispatch (`client/src/main.ts` + `@acklet/shared`):**
  - `acklet.com` (`localhost:4200`) -> `acklet-portal`
  - `tools.acklet.com` (`tools.localhost:4200`) -> `tools-hub`
  - `<slug>.acklet.com` (`<slug>.localhost:4200`) -> standalone `tool-*` app ([[03-modules/subdomain-routing]])
  - **Same-Origin Audio Exception:** `audio-trimmer` (`trim-audio`) and `audio-converter` intentionally route on the portal origin (`https://acklet.com/audio-*`) so in-memory audio handoffs never cross origins ([[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]).
- **UI & Design Foundation:**
  - All 17 standalone tool apps render inside `<ts-shell>` with unified Acklet Blue tokens, Spartan UI Helm primitives, dual-theme WCAG AA contrast ([[03-modules/design-system]]), 5-tier responsiveness ([[03-modules/responsive-design-system]]), and shared motion/feedback services ([[03-modules/motion-system]], [[03-modules/feedback-system]]).
- **Backend & Async Worker Architecture ([[03-modules/backend-core]] & [[03-modules/backend-file-converter-workers]]):**
  - **Spring Boot Core (`server/acklet/`):** 20 top-level packages covering auth/JWT, discovery, search (`pgvector`), AI gateway (`LangChain4j`), GitHub repo pipeline, publisher/admin moderation, unified feedback, and tool-specific backends (`clipboard`, `qr`, `shortener`, `barcode`, `jsonlens`, `converter`, plus legacy `airvault`).
  - **Data & Infra:** PostgreSQL 16 (`pgvector`), Redis 7, RabbitMQ 3.13, and Cloudflare R2 (S3 SDK) orchestrated locally via `server/acklet/docker-compose.yml` ([[07-operations/setup-and-local-dev]]).
  - **Reliability Patterns:** Rate limiting, SHA-256 checksums, magic-byte validation, and token encryption ([[03-modules/integration-and-reliability]]).

## 3. Goals
- Keep tool apps decoupled from portal internals (`check-shell-isolation.mjs`) while sharing a consistent shell and design language.
- Scale client-executed tools at zero server compute cost while isolating cloud conversion jobs behind RabbitMQ queues.

## 4. What We Have Done
- `2026-10-01` — Documented initial portal Information Architecture.
- `2026-12-09` — Reworked into full monorepo architecture overview linking all `03-modules/*` and `04-decisions/*`, applied Master Template, and linked [[00-index/README]].

## 5. What Remains
- Remove or archive remaining legacy stubs in `client/src/tools/` (`airvault/`, `data-lens/`) and `client/src/app/core/tool-registry/` once zero imports are confirmed.

## 6. What We Need To Do
- Register `tool-color-studio` and `tool-device-studio` in `client/angular.json` if standalone per-app `ng build` targets are required alongside lazy `main.ts` bootstrap.

## 7. What Can We Enhance
- Add an architecture diagram generator script that validates `TOOL_REGISTRY` entries against `client/apps/` and `02-features/` docs.

## 8. Future Plans
- Extract high-throughput document conversion workers (`backend/file-converter/`) into independently autoscaled worker containers when cloud traffic demands it.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-10-01 | Initial Information Architecture doc created | Define portal pages and shell layout | `docs/01-overview/architecture-overview.md` | Restore archived `Information Architecture.md` |
| 2026-12-09 | Reworked into monorepo architecture overview linking `03-modules/*`, applied Master Template | Phase 2/3 docs vault restructuring | `docs/01-overview/architecture-overview.md` | Restore Oct-1 version via git |
