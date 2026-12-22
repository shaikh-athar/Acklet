---
title: "Modules Map of Content (MOC)"
type: overview # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-16
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[00-index/features-map]]"
  - "[[01-overview/architecture-overview]]"
  - "[[00-index/features-moc]]"
depends_on:
  - "[[00-index/README]]"
tags:
  - acklet
  - moc
  - modules
  - architecture
---

# Modules Map of Content (MOC)

## 1. Basic Information
- **Summary:** Central index of all **15 shared frontend, cross-cutting UI, portal, and backend module documents** in `03-modules/`.
- **Purpose:** Map every workspace package (`client/packages/*`), portal (`client/src/`), `tools-hub`, Spring Boot package (`com.code.acklet.*`), and worker subsystem to a single living doc.
- **Scope:** Platform and shared technical modules supporting the 20 live tools; linked from [[00-index/README]].

## 2. Advanced Information
### 2.1 Frontend Platform, Packages & UI Systems

| Module Doc | Code / Package Roots | Responsibility |
|---|---|---|
| [[03-modules/tool-shell-and-registry]] | `client/packages/tool-shell/`, `client/packages/tool-registry/`, `client/apps/tools-hub/`, `shared/ui/tool-shell/` | Unified `<ts-shell>`, Spartan/Helm primitives, `TOOL_REGISTRY` manifests, Tools Hub, and surface isolation |
| [[03-modules/design-system]] | `client/packages/tool-shell/src/styles/tokens.css`, `shared/design/` | Canonical Acklet Blue tokens, Tailwind v4 `@theme`, dual-theme WCAG AA contrast, hub card accents |
| [[03-modules/responsive-design-system]] | `client/packages/tool-shell/` (`ResponsiveService`, mobile sheets/bars) | Breakpoints, adaptive tool layouts, bottom sheets, and mobile action bars |
| [[03-modules/motion-system]] | `client/src/app/shared/`, `shared/design/motion.scss` | Motion tokens, route/pop animations, `appViewport` `IntersectionObserver`, and `prefers-reduced-motion` |
| [[03-modules/subdomain-routing]] | `client/packages/shared/src/subdomain.util.ts`, `client/src/main.ts`, `Caddyfile` | Hostname/slug dispatch (`<slug>.acklet.com`), reserved subdomains, and same-origin audio routing |
| [[03-modules/acklet-portal]] | `client/src/` (`acklet-portal` in `angular.json`) | Portal public pages, OAuth/GitHub auth flows, and authenticated `/workspace` routes |
| [[03-modules/audio-shared-lib]] | `client/packages/audio/` (`@acklet/audio`) | Shared FFmpeg WASM service, in-memory `AudioFileStoreService`, validation, and zero-crossing utilities |
| [[03-modules/i18n-system]] | `client/public/assets/i18n/`, `client/packages/tool-shell/src/{i18n,services/tool-i18n.service.ts}`, `scripts/check-i18n.mjs` | Key-based runtime 26-language i18n, `Intl.*` plurals/formatting, RTL support, and translator parity checker |
| [[03-modules/smart-next-step-suggestions]] | `client/packages/{tool-registry,tool-shell}/`, `client/apps/tool-*` | Capability-driven Smart Next-Step Suggestions engine, privacy-safe local scoring, chip UI, and dev score breakdown |
| [[03-modules/share]] | `client/packages/tool-shell/src/components/topbar/ts-secondary-drawer*` | Bento More drawer & Share sub-panel (copy link, native `navigator.share`, lazy QR) |
| [[03-modules/login]] | `client/packages/tool-shell/src/services/tool-auth.service.ts`, `client/src/app/pages/auth/`, `com.code.acklet.auth` | Cross-host Google OAuth PKCE redirect login, HttpOnly cookie session, and guest vs portal sync |

### 2.2 Backend & Cross-Layer Modules

| Module Doc | Code / Package Roots | Responsibility |
|---|---|---|
| [[03-modules/backend-core]] | `server/acklet/src/main/java/com/code/acklet/*`, `db/migration/V1`–`V59` | All 20 Spring Boot packages, PostgreSQL + pgvector schema, Flyway migrations, Redis, and R2 storage |
| [[03-modules/backend-file-converter-workers]] | `backend/file-converter/` (`queue/`, `generators/`, `registry/conversions.json`), `com.code.acklet.converter` | RabbitMQ conversion queues, PDF/Image/Office/Text workers, and pure-Java document generators |
| [[03-modules/feedback-system]] | `com.code.acklet.feedback`, `V45__unified_feedback_system.sql`, `<app-feedback-modal>` | Unified user feedback ingestion, moderation lifecycle, and portal modal integration |
| [[03-modules/integration-and-reliability]] | Cross-layer (`acklet-portal`, `tools-hub`, `tool-online-clipboard`, Spring Boot, Redis, RabbitMQ) | Cross-service reliability traces, failure modes, and integration contracts |

## 3. Goals
- Keep every shared package and backend service documented in `03-modules/` with accurate code-root links and zero legacy Windows drive-letter paths or Cyan `#06b6d4` drift.

## 4. What We Have Done
- `2026-12-09` — Consolidated 11 module specs covering 100% of `client/packages/*`, `acklet-portal`, `tools-hub`, and `server/acklet/` + `backend/file-converter/`.
- `2026-12-16` — Added [[03-modules/i18n-system]] covering runtime JSON localization, `Intl.PluralRules`, RTL layout rules, `scripts/check-i18n.mjs`, and translator workflow.
- `2026-12-16` — Added [[03-modules/smart-next-step-suggestions]] (Phases 1–6 implemented), [[03-modules/share]], [[03-modules/login]], and [[00-index/features-map]].

## 5. What Remains
- Keep module docs synchronized when new shared packages or Spring Boot packages are introduced.

## 6. What We Need To Do
- Update [[03-modules/backend-core]] whenever new Flyway migrations (`V60+`) are added.

## 7. What Can We Enhance
- Add dependency graphs linking each tool in [[00-index/features-moc]] to its required modules.

## 8. Future Plans
- Document future shared worker or WASM packages here as separate `03-modules/*.md` entries.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created Modules MOC indexing all 11 platform & backend module docs | Phase 2 vault restructuring | `00-index/modules-moc.md` | Remove file if reverting vault structure |
| 2026-12-16 | Linked `smart-next-step-suggestions` module doc | Smart Next-Step Suggestions Phase 1 audit | `docs/00-index/modules-moc.md` | Remove table row, bullet, and history row |
| 2026-12-16 | Added `share`, `login`, and `features-map` links, updated module count (`15`), and updated `smart-next-step-suggestions` description | Documented all 5 cross-cutting platform features accurately | `docs/00-index/modules-moc.md` | Revert added rows and module count in `modules-moc.md` |
