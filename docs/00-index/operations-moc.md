---
title: "Operations Map of Content (MOC)"
type: overview # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-12
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[00-index/modules-moc]]"
  - "[[00-index/decisions-moc]]"
depends_on:
  - "[[00-index/README]]"
tags:
  - acklet
  - moc
  - operations
  - runbooks
---

# Operations Map of Content (MOC)

## 1. Basic Information
- **Summary:** Central index of all operational runbooks, build/local-dev setup, verification scripts, performance guidelines, external integrations, licensing notices, and active technical spikes under `07-operations/`.
- **Purpose:** Give developers a single starting point from [[00-index/README]] for running, building, verifying, and auditing the Acklet monorepo.
- **Scope:** All 7 operational deliverables in `07-operations/`, including `07-operations/spikes/`.

## 2. Advanced Information
### 2.1 Operations & Runbook Index

| Document | Scope | Key Tooling / Files Covered |
|---|---|---|
| [[07-operations/setup-and-local-dev]] | Local infra, proxy, and environment setup | `Caddyfile`, `client/proxy.conf.json`, `server/acklet/docker-compose.yml`, `.env.example`, `tests/run_e2e.py` |
| [[07-operations/build-configuration]] | Angular, Maven, Docker & workspace build setup | `client/angular.json` (17 projects), `client/package.json`, `client/tsconfig.json`, `server/acklet/pom.xml`, `Dockerfile` |
| [[07-operations/verification-guide]] | 3-tier verification & surface/UI guards | `scripts/verify.mjs` (-A/-B/-C), `check-surface-scope.mjs`, `check-shell-isolation.mjs`, `check-glass.mjs`, `smoke-test-qr-flow.sh`, `tests/run_e2e.py` |
| [[07-operations/performance-optimization]] | Rendering, scroll, NgZone & OnPush performance | `?perf=` switches, `OnPush`/NgZone patterns, smart-scope checks |
| [[07-operations/google-workspace-integration]] | Google Cloud OAuth 2.0 & Drive API v3 setup | `PlatformOpenController`, `PlatformOpenService`, [[02-features/file-converter/README]] |
| [[07-operations/dropbox-integration]] | Dropbox OAuth 2.0 PKCE import/export (anonymous & signed-in) | `CloudStorageController`, `CloudDropboxService`, `V60__cloud_oauth_connections.sql` |
| [[07-operations/operation-pages]] | Dedicated operation URLs, prerendering, keyword search & Batch 1–3 rollouts | `operations.config.ts`, `operation-search.matcher.ts`, `prerender-operations.mjs`, `generate-sitemap.mjs` |
| [[07-operations/third-party-notices-and-licenses]] | Commercial & OSS encoder/codec license compliance | Pure-TS codecs, MozJPEG/OxiPNG/libwebp, GPL rejections ([[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]) |
| [[07-operations/spikes/pdf-password-spike-report]] | PDF Item 5 AES-256 unlock/protect PoC & recommendation | `@mssio/qpdf-wasm`, [pdf-password-poc.mjs](../07-operations/spikes/pdf-password-poc.mjs), [[04-decisions/ADR-005-pdf-password-qpdf-wasm]] |

## 3. Goals
- Keep every developer setup, build, verification, and legal compliance guide current and free of stale clone paths or missing local `docker-compose.yml` links.

## 4. What We Have Done
- `2026-12-09` — Consolidated all operational docs and `spikes/` under `07-operations/` and indexed them here.
- `2026-12-11` — Added [[07-operations/dropbox-integration]] covering cross-tool Dropbox OAuth 2.0 PKCE import/export.
- `2026-12-12` — Added [[07-operations/operation-pages]] documenting Phase 0–3 Batch 1 operation pages, build-time prerendering, and keyword search.

## 5. What Remains
- Keep `setup-and-local-dev.md` and `verification-guide.md` aligned whenever scripts in `scripts/` or Docker services change.

## 6. What We Need To Do
- Run `node scripts/verify.mjs` commands documented in [[07-operations/verification-guide]] before shipping changes.

## 7. What Can We Enhance
- Archive or graduate `07-operations/spikes/pdf-password-spike-report.md` once PDF password protect/unlock ships in [[02-features/pdf-tools/README]].

## 8. Future Plans
- Add production deployment and observability runbooks under `07-operations/` as needed.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created Operations MOC indexing all 7 `07-operations/` items | Phase 2 vault restructuring | `00-index/operations-moc.md` | Remove file if reverting vault structure |
| 2026-12-11 | Indexed `dropbox-integration.md` | Document shared Dropbox import/export architecture | `docs/00-index/operations-moc.md`, `docs/07-operations/dropbox-integration.md` | Revert commit updating `operations-moc.md` |
| 2026-12-12 | Indexed `operation-pages.md` | Document operation pages Phase 0–3 Batch 1 architecture and batch plan | `docs/00-index/operations-moc.md`, `docs/07-operations/operation-pages.md` | Revert commit updating `operations-moc.md` |
