---
title: "Acklet Engineering Principles"
type: overview
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "Acklet Engineering"
related:
  - "[[00-index/README]]"
  - "[[01-overview/architecture-overview]]"
  - "[[07-operations/verification-guide]]"
depends_on:
  - "[[01-overview/product-constitution]]"
  - "[[01-overview/ux-and-brand]]"
tags:
  - acklet
  - overview
  - engineering
  - principles
  - quality
---

# Acklet Engineering Principles

## 1. Basic Information
- **Summary:** Establishes the engineering standards, modularity rules, security-by-default posture, and operational discipline across Acklet's frontend and backend codebases.
- **Purpose:** Keeps engineering focused on reliability, maintainability, and user trust in service of [[01-overview/product-constitution]] and [[01-overview/ux-and-brand]].
- **Scope:** Frontend/backend responsibility split, API/data contracts, surface isolation, performance-by-design, testing tiers, and engineering anti-patterns.
- **Entry Point / URL:** Root vault [[00-index/README]] and repo rules in [AGENTS.md](../../.agents/AGENTS.md).

## 2. Advanced Information
- **Seven Core Engineering Tenets:**
  1. **Product Before Technology** — Adopt tools only when they solve real user or reliability needs.
  2. **Simplicity Before Cleverness (YAGNI)** — Reuse existing helpers, platform APIs, and workspace packages before writing custom abstractions.
  3. **Reliability Before Features** — Consistent behavior beats rapid shipping of fragile functionality.
  4. **Performance Is a Feature** — Use `ChangeDetectionStrategy.OnPush`, `NgZone.runOutsideAngular` for hot pointer/scroll handlers, Web Workers for heavy codecs, and atomic DB updates ([[07-operations/performance-optimization]]).
  5. **Modular Monolith & Surface Isolation** — Enforce strict boundaries across the four repository surfaces (`tools`, `acklet`, `shared`, `meta`) via `scripts/check-surface-scope.mjs` and `scripts/check-shell-isolation.mjs`.
  6. **Security & Privacy By Default** — Execute client-side when possible; validate magic bytes, URL schemes (SSRF), and inputs server-side; encrypt stored OAuth/integration tokens with AES-256-GCM; never expose secrets.
  7. **Observability & Reversibility** — Structured error handling, health/actuator endpoints, Flyway schema migrations (`V1`–`V59`), and clean rollback paths.
- **Frontend vs. Backend Boundary:**
  - **Frontend (`client/`):** Presentation, Angular Signals state, accessibility, responsive workflows, and client-side Web Worker/WASM processing (`executionMode: 'browser'`).
  - **Backend (`server/acklet/` & `backend/file-converter/`):** Persistence, authentication/JWT, rate limiting, cloud conversion workers, AI gateway, and external API proxying ([[03-modules/backend-core]]).
- **Verification & Quality Gates:**
  - Three-tier automated pipeline (`scripts/verify.mjs -A / -B / -C`) plus targeted Light/Dark localhost verification for UI changes ([[07-operations/verification-guide]]).
  - Every non-trivial architectural change is recorded as an ADR under [[04-decisions/README]].
- **Anti-Patterns Prohibited:** Premature microservices, duplicating `tool-shell` primitives inside tool apps, hardcoded theme hex colors that break Light/Dark contrast, silencing failing tests, and unverified "done" claims.

## 3. Goals
- Keep every PR scoped cleanly to its target surface with zero cross-surface shell leaks.
- Maintain fast feedback loops (`~3–5s` Level A checks) alongside rigorous integration gates (`-C`).

## 4. What We Have Done
- `2026-10-01` — Authored initial `Acklet Engineering Principles.md`.
- `2026-12-09` — Condensed into Master Template format aligned with surface isolation, `verify.mjs` tiers, and [[00-index/README]].

## 5. What Remains
- Expand unit/E2E coverage across remaining standalone tool apps and backend conversion workers.

## 6. What We Need To Do
- Enforce `check:scope`, `check:shell-isolation`, and `check:glass` in CI for every pull request.

## 7. What Can We Enhance
- Add automated docs link/frontmatter verification to the pre-commit/CI workflow.

## 8. Future Plans
- Scale backend conversion workers and AI services horizontally behind RabbitMQ queues without rewriting the modular Spring Boot core.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-10-01 | Initial Engineering Principles created | Codify architectural and quality rules | `docs/01-overview/engineering-principles.md` | Restore Oct-1 version |
| 2026-12-09 | Condensed to Master Template aligned with surface isolation & `verify.mjs` | Phase 2/3 docs vault consolidation | `docs/01-overview/engineering-principles.md` | Revert via git history |
