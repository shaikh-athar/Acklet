---
title: "Local Setup & Development Environment"
type: operations
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/operations-moc]]"
  - "[[07-operations/build-configuration]]"
  - "[[07-operations/verification-guide]]"
  - "[[03-modules/subdomain-routing]]"
depends_on:
  - "[[01-overview/tech-stack]]"
  - "[[01-overview/architecture-overview]]"
tags:
  - acklet
  - operations
  - setup
  - local-dev
  - docker
---

# Local Setup & Development Environment

## 1. Basic Information
- **Summary:** Step-by-step runbook for bringing up Acklet's local infrastructure (`postgres`, `redis`, `rabbitmq`), Spring Boot backend, Angular dev proxy, Caddy reverse proxy, wildcard `*.localhost` subdomain routing, and Python E2E harness.
- **Purpose:** Gives developers a reproducible local stack matching [[01-overview/tech-stack]] and [[01-overview/architecture-overview]].
- **Scope:** Local environment setup, environment variable templates, Docker Compose infra, Angular/Caddy proxy setup, and E2E test execution. Production build details live in [[07-operations/build-configuration]].
- **Entry Point / URL:** [[00-index/operations-moc]], portal `http://localhost:4200`, Caddy proxy `http://localhost:3000`, backend `http://localhost:8080`.

## 2. Advanced Information
- **Prerequisites:**
  - Node.js `24.x` + npm `11.16.0` (see [client/package.json](../../client/package.json))
  - Java `21` (required by [server/acklet/pom.xml](../../server/acklet/pom.xml); on macOS with Java 26 installed, `scripts/verify.mjs` auto-resolves `/usr/libexec/java_home -v 21`)
  - Docker Desktop / Engine (for PostgreSQL + `pgvector`, Redis, RabbitMQ)
  - Optional: Caddy (for unified `:3000` reverse proxy), Python 3 (for [tests/run_e2e.py](../../tests/run_e2e.py))
- **Step 1 — Environment Variables:**
  - Copy [server/acklet/.env.example](../../server/acklet/.env.example) to `server/acklet/.env` and configure `DB_*`, `REDIS_*`, `RABBITMQ_*`, `JWT_SECRET`, `APP_ENCRYPTION_KEY`, OAuth (`GOOGLE_*`, `GITHUB_*`), and AI keys (`MISTRAL_*`, `GEMINI_*`).
  - Reference root [.env.example](../../.env.example) for LAN CORS (`CORS_ALLOWED_ORIGINS`), tunnel testing (`ngrok`), and Mail.tm overrides (`MAILTM_*`).
- **Step 2 — Infrastructure Services (`server/acklet/docker-compose.yml`):**
  - Start PostgreSQL (`pgvector/pgvector:pg16` on `5433:5432`), Redis (`redis:7-alpine` on `6379:6379`), and RabbitMQ (`rabbitmq:3.13-management-alpine` on `5672` AMQP and `15672` management UI):
    ```bash
    docker compose -f server/acklet/docker-compose.yml up -d
    ```
  - Note: There is no root `docker-compose.yml`; [server/acklet/docker-compose.yml](../../server/acklet/docker-compose.yml) is the single local infra definition.
- **Step 3 — Spring Boot Backend (`server/acklet/`):**
  ```bash
  cd server/acklet
  ./mvnw spring-boot:run
  ```
  - Flyway runs migrations `V1`–`V59` automatically against PostgreSQL on `:5433`.
- **Step 4 — Angular Frontend & Proxy (`client/`):**
  ```bash
  cd client
  npm install
  npm start   # ng serve (uses client/proxy.conf.json on port 4200)
  ```
  - [client/proxy.conf.json](../../client/proxy.conf.json) forwards `/api`, `/q/`, and `/s/` to `http://localhost:8080`, and rewrites `/mail-api` to `https://api.mail.tm`.
  - **Local Tools Host (RFC 6761):** Modern browsers resolve `tools.localhost` (and legacy `*.localhost`) directly to `127.0.0.1` without `/etc/hosts` edits (add `127.0.0.1 tools.localhost` to `/etc/hosts` only if a tool/browser fails RFC 6761 resolution) ([[03-modules/subdomain-routing]]):
    - Portal: `http://localhost:4200`
    - Tools Hub: `http://tools.localhost:4200`
    - Any tool: `http://tools.localhost:4200/<slug>` (e.g., `http://tools.localhost:4200/clipboard`, `http://tools.localhost:4200/image-compressor`, `http://tools.localhost:4200/color-studio/color-picker`)
    - Legacy `<slug>.localhost:4200` URLs redirect client-side (`ng serve`) or return HTTP `301` (`Caddyfile` on `:3000`) to `http://tools.localhost:4200/<slug>`
    - Query fallback when testing single-host: `http://localhost:4200/?tool=<slug>` (on `tools.localhost:4200`)
- **Step 5 — Optional Caddy Unified Proxy (`Caddyfile`):**
  - Root [Caddyfile](../../Caddyfile) listens on `:3000`, serving `tools.localhost:3000`, redirecting all legacy `<tool>.localhost:3000` hosts with `301` to `tools.localhost:3000/<slug>`, returning `404` for unknown `*.localhost:3000` or `/airvault*`, and forwarding `/api/*` to `localhost:8080`:
    ```bash
    caddy run --config Caddyfile
    ```
- **Step 6 — E2E & Smoke Tests:**
  - File Converter E2E (`http://localhost:8080/api/file-converter`): `python3 tests/run_e2e.py`
  - QR Hosted Link Smoke Test: `./scripts/smoke-test-qr-flow.sh http://localhost:8080`
  - Fast/Feature/Integration verification: `node scripts/verify.mjs -A / -B / -C` ([[07-operations/verification-guide]]).

## 3. Goals
- Enable a new engineer to boot the full Acklet stack (infra + backend + subdomain frontend) in under 5 minutes.
- Eliminate undocumented environment pitfalls (missing Java 21 selection, wrong `docker-compose.yml` path, CORS/proxy mismatches).

## 4. What We Have Done
- `2026-12-09` — Authored `setup-and-local-dev.md` grounded in `Caddyfile`, `client/proxy.conf.json`, `server/acklet/docker-compose.yml`, `.env.example` templates, and `tests/run_e2e.py`.
- `2026-12-11` — Updated local URLs to `http://tools.localhost:4200/<slug>` and documented Caddy `:3000` `301` redirect behavior and `/etc/hosts` fallback note.

## 5. What Remains
- Add a health-check wrapper command confirming all three Docker services + `:8080` + `:4200` are ready before running E2E suites.

## 6. What We Need To Do
- Keep `server/acklet/.env.example` updated whenever new backend configuration properties (such as Google OAuth keys in [[07-operations/google-workspace-integration]]) are introduced.

## 7. What Can We Enhance
- Add a single `Makefile` or root helper script if onboarding teams request one-command infra + backend + frontend startup.

## 8. Future Plans
- Document optional local LibreOffice/headless office daemon setup alongside `jodconverter-local` when cloud Office conversion workers are active locally.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `setup-and-local-dev.md` covering Docker, Spring Boot, Angular proxy, Caddy, and E2E | Phase 2/3 docs vault creation | `docs/07-operations/setup-and-local-dev.md` | Archive doc to `08-archive/` |
| 2026-12-11 | Updated local dev tool URLs to `http://tools.localhost:4200/<slug>` and documented Caddy `:3000` 301s | Path-based tools host migration ([[04-decisions/ADR-009-path-based-tools-host-migration]]) | `docs/07-operations/setup-and-local-dev.md`, `Caddyfile` | Revert commit updating `setup-and-local-dev.md` |
