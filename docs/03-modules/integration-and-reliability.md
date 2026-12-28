---
title: "End-to-End Integration & Product Reliability"
type: module
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[02-features/online-clipboard/README]]"
  - "[[03-modules/design-system]]"
  - "[[07-operations/verification-guide]]"
  - "[[07-operations/build-configuration]]"
depends_on:
  - "[[03-modules/acklet-portal]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/backend-core]]"
tags: [module, integration, reliability, cors, auth, clipboard, verification]
---

# End-to-End Integration & Product Reliability

## 1. Basic Information
- **Summary:** Cross-layer integration map, verified defect resolutions (CORS `X-Owner-Token`, environment API base URLs), end-to-end workflow traces, and Level C verification baselines across Acklet's frontend, backend, PostgreSQL, Redis, and RabbitMQ stack.
- **Purpose:** Documents how standalone tool apps, the Acklet portal, and the Spring Boot backend coordinate in production and how regressions are caught before release.
- **Scope:** Covers integration boundaries between [[03-modules/acklet-portal]], [[03-modules/tool-shell-and-registry]], [[03-modules/backend-core]], data stores, and `verify.mjs` Level C checks.
- **Entry Point / URL:** Unified verification via [verify.mjs](../../scripts/verify.mjs) (`node scripts/verify.mjs -C`); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `integration-and-reliability`
  - `surface:` `meta`
  - `execution_mode:` `cloud`
  - `code_roots:` [SecurityConfig.java](../../server/acklet/src/main/java/com/code/acklet/shared/security/SecurityConfig.java), [verify.mjs](../../scripts/verify.mjs), `client/src/app/core/services/`
- **Architecture & Component Map:**
  - **System Components:**
    - `acklet-portal` (Angular 22 SPA): Auth, workspace, discovery, reviews, blog, admin.
    - Standalone Tool Apps (`client/apps/tool-*`) + `tools-hub` + `@acklet/tool-shell`: Subdomain/same-origin micro-apps.
    - Spring Boot Backend (Java 21 / Spring Boot `3.4.1`): REST API gateway, JWT/CORS/rate limiting, domain events.
    - PostgreSQL (`pgvector/pgvector:pg16`, local port `5433:5432`), Redis 7 (`6379`), RabbitMQ 3.13 (`5672` / `15672`).
  - **Resolved Cross-Layer Defects:**
    1. **CORS Preflight on `X-Owner-Token`:** Added `"X-Owner-Token"` to `setAllowedHeaders()` and `setExposedHeaders()` in `SecurityConfig.java`, fixing silent fallback to local memory in [[02-features/online-clipboard/README]].
    2. **Hardcoded Localhost API Base URLs:** Refactored portal core services (`tools`, `auth`, `reviews`, `blog`, `community`, `admin`, `notification`, `publisher`, `workspace-state`, `github`) and publish wizard/preview components to use `environment.apiBaseUrl`.
  - **Core End-to-End Workflow Traces:**
    - **Clipboard Create/Sync:** `ClipboardComponent` -> `ClipboardApiService` (`POST /api/v1/clipboard/shares/{code}/text` w/ `X-Owner-Token`) -> `SecurityConfig` -> `ClipboardController` -> PostgreSQL `clipboard_items` (`V52`–`V53`), plus `BroadcastChannel('acklet_clipboard_sync')` and 3s polling fallback. Chunked uploads (`uploads/init`, `chunks/{n}`, `complete`) are live via `ClipboardFileStorageService`.
    - **Auth Token Rotation:** `AuthService.refreshToken()` -> `authInterceptor` (`withCredentials: true`, `X-Correlation-ID`, `X-XSRF-TOKEN`) -> `AuthController.refresh()` -> Redis blacklist/session check -> `JwtTokenProvider` rotates `acklet_refresh_token` HttpOnly cookie.
    - **Tool Discovery & Reviews:** `ToolDetailComponent` -> `ToolController` / `ToolReviewController` -> PostgreSQL `tool_reviews` -> `RabbitMqEventPublisher.publishToolReviewed()` (`tools.exchange`, non-blocking fallback if broker is offline).
- **Interfaces, APIs & Data Model:**
  - See [[03-modules/backend-core]] for `ApiResponse<T>` envelope and Flyway schema contracts.
  - See [[07-operations/build-configuration]] and [[07-operations/verification-guide]] for local/CI build matrices.
- **Dependencies & Licensing:**
  - Verification orchestrated by `scripts/verify.mjs`, `scripts/check-glass.mjs`, `scripts/check-shell-isolation.mjs`, `scripts/check-surface-scope.mjs`, and `tests/run_e2e.py`.
- **Design System, Accessibility & Responsive Constraints:**
  - Design and glass styling constraints verified automatically on every Level A/B/C run (`npm run check:glass`).
- **Security, Privacy & Performance:**
  - Level C integration baseline (`node scripts/verify.mjs --level=C`): 10/10 checks passing (Glass styling, Tool shell isolation, `tsc -b`, Vitest shared unit tests, Maven `test-compile`, `tool-online-clipboard` build, backend crypto/security tests, `acklet-portal` build, `tools-hub` build, `AckletApplicationTests`).

## 3. Goals
- Ensure zero silent client-side fallbacks caused by CORS, environment URL, or serialization mismatches.
- Keep Level A (`~4s`), Level B (`~14s`), and Level C (`~30–47s`) verification pipelines green across frontend and backend changes.

## 4. What We Have Done
- `2026-10-20` — Resolved `X-Owner-Token` CORS preflight rejection, replaced hardcoded `localhost:8080` service URLs, shipped chunked clipboard storage, and achieved 10/10 pass on `verify.mjs --level=C`.
- `2026-12-09` — Migrated to Master Template; fixed links to `online-clipboard`, `design-system`, `verification-guide`, and `build-configuration`, and updated Angular 22 / Spring Boot 3.4.1 versions.

## 5. What Remains
- Expand `verify.mjs` Level C smoke checks to cover newer backend-backed tools (`qr-links`, `short-links`, `temp-codes`) alongside `tool-online-clipboard`.

## 6. What We Need To Do
- Integrate `scripts/smoke-test-qr-flow.sh` and `tests/run_e2e.py` assertions into CI integration schedules.

## 7. What Can We Enhance
- Add contract-testing fixtures verifying Angular DTO interfaces stay in sync with Java controller DTOs.

## 8. Future Plans
- Automate full Docker Compose (`postgres` + `redis` + `rabbitmq`) Testcontainers smoke suites on release branches.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Migrated to Master Template; fixed relative doc links to Obsidian wikilinks, updated stack versions (Angular 22 / Spring Boot 3.4.1) | Phase 2 vault migration | `docs/03-modules/integration-and-reliability.md` | Restore from `git checkout HEAD -- docs/` |
