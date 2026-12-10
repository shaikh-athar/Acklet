---
title: "Build & Docker Configuration"
type: operations
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/operations-moc]]"
  - "[[07-operations/verification-guide]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[07-operations/setup-and-local-dev]]"
  - "[[01-overview/tech-stack]]"
tags:
  - acklet
  - operations
  - build
  - angular
  - docker
---

# Build & Docker Configuration

## 1. Basic Information
- **Summary:** Documents Acklet's Angular multi-project workspace configuration (`client/angular.json`), Maven/Docker backend build (`server/acklet/`), `.gitignore` rules, and environment descriptors.
- **Purpose:** Provides exact build targets and infrastructure file paths matching [[01-overview/tech-stack]] and [[07-operations/setup-and-local-dev]].
- **Scope:** Frontend project builds across `acklet-portal`, `tools-hub`, and all 17 `tool-*` apps, plus backend Maven/Docker builds.
- **Entry Point / URL:** [[00-index/operations-moc]], [client/angular.json](../../client/angular.json), [server/acklet/pom.xml](../../server/acklet/pom.xml).

## 2. Advanced Information
- **Tracked Infrastructure & Build Files:**
  - Root [.gitignore](../../.gitignore) covering OS/IDE files, `node_modules/`, `dist/`, `.angular/`, `target/`, `build/`, and `.env*` secrets (excluding `.env.example`).
  - Infra compose descriptor: [server/acklet/docker-compose.yml](../../server/acklet/docker-compose.yml) (provisions `acklet-postgres` `pgvector/pgvector:pg16` on `5433:5432`, `acklet-redis` `redis:7-alpine` on `6379`, and `acklet-rabbitmq` `rabbitmq:3.13-management-alpine` on `5672`/`15672`).
  - Backend Maven descriptor: [server/acklet/pom.xml](../../server/acklet/pom.xml) (Java 21, Spring Boot `3.4.1`).
  - Backend container build: [server/acklet/Dockerfile](../../server/acklet/Dockerfile).
- **Frontend Workspace (`client/angular.json` & `client/tsconfig.json`):**
  - TypeScript path aliases in [client/tsconfig.json](../../client/tsconfig.json) map `@acklet/audio`, `@acklet/tool-registry`, `@acklet/tool-shell`, `@acklet/tool-shell/helm/*`, `@acklet/shared`, `shared/ui/*`, and `@spartan-ng/helm/*`.
  - `client/angular.json` defines **17 buildable Angular projects** (`acklet-portal`, `tools-hub`, and 15 `tool-*` apps):
    - Portal & Hub: `acklet-portal` (`root: "."`, outputs to `client/dist/acklet-portal`), `tools-hub`
    - Standalone `tool-*` projects in `angular.json`: `tool-online-clipboard`, `tool-qr-generator`, `tool-urlshortener`, `tool-barcode-generator`, `tool-datalens`, `tool-temp-email`, `tool-file-converter`, `tool-timezone-converter`, `tool-watermark-remover`, `tool-image-compressor`, `tool-pdf`, `tool-passport-photo`, `tool-photo-metadata`, `tool-audio-trimmer`, `tool-audio-converter`
    - **Lazy-Bootstrapped Tool Apps:** `client/apps/tool-color-studio/` and `client/apps/tool-device-studio/` are not separate projects in `angular.json`; they are lazy-bootstrapped via [client/src/main.ts](../../client/src/main.ts) and [client/src/app/app.routes.ts](../../client/src/app/app.routes.ts) inside the main bundle ([[03-modules/tool-shell-and-registry]]).
  - Build commands (from `client/`):
    ```bash
    npm run build                         # Builds acklet-portal
    npx ng build tools-hub                # Builds Tools Hub
    npx ng build <tool-project-name>      # e.g. npx ng build tool-qr-generator
    ```
  - CommonJS allowlist in `angular.json` includes `qrcode`, `lottie-web`, and `dijkstrajs` to eliminate build optimization bailout warnings ([[07-operations/performance-optimization]]).
- **Environment Configuration:**
  - `client/src/environments/environment.ts` (development) and `client/src/environments/environment.prod.ts` (production) supply `apiBaseUrl` and origin helpers; cross-tool/subdomain URLs resolve dynamically via `getPortalUrl()`, `getToolsHubUrl()`, and `getToolUrl()` in [subdomain.util.ts](../../client/packages/shared/src/subdomain.util.ts).
- **Backend Container Build (`server/acklet/`):**
  ```bash
  docker build -f server/acklet/Dockerfile -t acklet-backend server/acklet
  ```
- **Verification:** Run tiered checks via `node scripts/verify.mjs` ([[07-operations/verification-guide]]).

## 3. Goals
- Keep all build paths, Docker Compose references, and Angular project targets 100% accurate to the repository layout.
- Ensure isolated per-app builds (`ng build <app>`) remain fast and warning-free.

## 4. What We Have Done
- `2026-10-20` — Created initial build & Docker configuration doc.
- `2026-12-09` — Updated for all 17 `tool-*` apps (including `angular.json` 15 `tool-*` entries + 2 lazy-bootstrapped apps), replaced broken root `docker-compose.yml` & `file://` links with `../../server/acklet/docker-compose.yml`, removed legacy AirVault helper reference, and applied Master Template.

## 5. What Remains
- Decide whether `tool-color-studio` and `tool-device-studio` should receive dedicated `angular.json` project entries for independent static deployments.

## 6. What We Need To Do
- Add `docs/.obsidian/workspace.json` and `.obsidian-mcp/` to `.gitignore` if not already ignored so local Obsidian UI state stays untracked.

## 7. What Can We Enhance
- Add a CI build matrix script that incrementally builds only `tool-*` apps touched in a PR.

## 8. Future Plans
- Document multi-stage container builds if `backend/file-converter/` workers split into a separate deployable image.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-10-20 | Initial Build & Docker Configuration created | Document build and infra setup | `docs/07-operations/build-configuration.md` | Restore Oct-20 version |
| 2026-12-09 | Fixed `docker-compose.yml` & `file://` links, documented all 17 `tool-*` apps, applied Master Template | Phase 2/3 docs vault restructuring | `docs/07-operations/build-configuration.md` | Revert via git history |
