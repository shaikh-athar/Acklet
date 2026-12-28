---
title: "Automated Verification & Quality Gates Guide"
type: operations
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/operations-moc]]"
  - "[[07-operations/setup-and-local-dev]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[07-operations/build-configuration]]"
tags:
  - acklet
  - operations
  - verification
  - testing
  - scripts
---

# Automated Verification & Quality Gates Guide

## 1. Basic Information
- **Summary:** Defines Acklet's tiered verification runner (`scripts/verify.mjs`), surface/shell/glass guard scripts, QR hosted-link smoke test, Python E2E suite (`tests/run_e2e.py`), and targeted browser check discipline.
- **Purpose:** Catches TypeScript, Angular, Java/Maven, glass-token, and surface-isolation regressions quickly without forcing slow full builds on every minor edit ([[07-operations/build-configuration]]).
- **Scope:** Covers all 5 scripts in `scripts/`, `tests/run_e2e.py`, Java 21 macOS toolchain handling, and browser verification rules.
- **Entry Point / URL:** [[00-index/operations-moc]] and [scripts/verify.mjs](../../scripts/verify.mjs).

## 2. Advanced Information
- **Three-Tier Verification Pipeline (`scripts/verify.mjs`):**
  ```text
  Level A (-A / default, ~3-5s):
    ├── Glass Styling Constraints (scripts/check-glass.mjs)
    ├── Tool Shell & Portal Isolation (scripts/check-shell-isolation.mjs)
    ├── TypeScript Typecheck (tsc -b --noEmit)
    ├── Shared Package Unit Tests (vitest)
    └── Backend Java Test Compilation (./mvnw test-compile)

  Level B (-B / --feature, ~12-23s):
    ├── All Level A Checks
    ├── Affected Angular App Build (ng build <app>, default tool-online-clipboard)
    └── Backend Security & Crypto Unit Tests (./mvnw test)

  Level C (-C / --integration, ~30-55s):
    ├── All Level B Checks
    ├── Core Angular Builds (acklet-portal, tool-online-clipboard, tools-hub)
    └── Spring Boot Context Load (AckletApplicationTests)
  ```
- **Smart Scope Detection & Flags:**
  - `verify.mjs` inspects `git status --porcelain` (unless `--all` or `-C` is passed) to skip unchanged `server/` or `client/` layers automatically while reporting skipped steps honestly.
  - On macOS, `verify.mjs` auto-detects Java 21 via `/usr/libexec/java_home -v 21` when `JAVA_HOME` is unset or points to Java 26 (avoiding Byte Buddy/Mockito failures).
  - Common invocations:
    ```bash
    node scripts/verify.mjs -A
    node scripts/verify.mjs -B --app=tool-qr-generator
    node scripts/verify.mjs -C
    node scripts/verify.mjs --frontend
    node scripts/verify.mjs --backend
    node scripts/verify.mjs --scope=tools
    ```
- **All Five `scripts/` Quality & Smoke Scripts:**
  1. [scripts/verify.mjs](../../scripts/verify.mjs) — Unified `-A` / `-B` / `-C` runner.
  2. [scripts/check-surface-scope.mjs](../../scripts/check-surface-scope.mjs) (`npm run check:scope -- <tools|acklet|shared|meta>`) — Verifies git changes stay strictly inside the allowed surface globs (`client/apps/*`, `client/src/*`, `client/packages/*`, etc.).
  3. [scripts/check-shell-isolation.mjs](../../scripts/check-shell-isolation.mjs) — Ensures standalone `client/apps/tool-*` apps and `client/packages/tool-shell/` never import from portal `client/src/` ([[03-modules/tool-shell-and-registry]]).
  4. [scripts/check-glass.mjs](../../scripts/check-glass.mjs) (`npm run check:glass`) — Enforces `--ts-a1`/`--ts-a2`/`--ts-b1`/`--ts-b2` fill alpha `>= 0.25`, `--ts-edge` ring alpha `>= 0.08`, and required `backdrop-filter` / `border-radius` / `box-shadow` rules in `tool-shell` ([[03-modules/design-system]]).
  5. [scripts/smoke-test-qr-flow.sh](../../scripts/smoke-test-qr-flow.sh) — End-to-end HTTP smoke test against a running backend (`http://localhost:8080` or `:4200`) verifying QR short-link creation, `302` URL redirect, `200` text viewer, `404` handling, scheme security, and security headers.
- **Python E2E Harness (`tests/run_e2e.py`):**
  - [tests/run_e2e.py](../../tests/run_e2e.py) exercises `http://localhost:8080/api/file-converter` against fixture files in `tests/corpus/` (`submit_job`, polling, file download, `X-File-Checksum` verification, PDF/Office output inspection) and writes reports to `tests/reports/`.
- **Targeted Browser Verification Rules:**
  - Skip browser runs when no UI template or CSS changed.
  - When UI changed, inspect both **Light and Dark themes** at mobile (`390 × 844`) and desktop (`1440 × 900`) viewports, querying computed DOM styles/bounding boxes rather than running repetitive full-page exploration loops.
- **Known Test Notes:**
  - `client/vite.config.ts` maps `@acklet/tool-registry`, `@acklet/tool-shell`, and `@acklet/shared` aliases for Vitest.

## 3. Goals
- Keep Level A feedback under ~5 seconds so developers and agents verify after every meaningful edit.
- Enforce surface isolation, glass contrast tokens, and zero-regression builds deterministically.

## 4. What We Have Done
- `2026-10-20` — Created initial `verification-guide.md` for `verify.mjs` tiers.
- `2026-12-09` — Expanded to cover all 5 `scripts/*` scripts and `tests/run_e2e.py`, fixed broken relative links, and applied Master Template.

## 5. What Remains
- Ensure every `tool-*` app in `client/angular.json` has an active Vitest suite runnable via `npx vitest run apps/<tool-app>`.

## 6. What We Need To Do
- Wire `check-surface-scope.mjs` and `verify.mjs -C` into automated CI branch checks.

## 7. What Can We Enhance
- Add an optional `--all-apps` flag to `verify.mjs -C` to build all 17 Angular projects on release branches.

## 8. Future Plans
- Add Playwright/headless contrast assertions covering Light/Dark WCAG AA (`>= 4.5:1`) across every tool landing page.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-10-20 | Initial Verification Guide created | Document `-A`/`-B`/`-C` runner | `docs/07-operations/verification-guide.md` | Restore Oct-20 version |
| 2026-12-09 | Added all 5 `scripts/*` & `tests/run_e2e.py`, fixed links, applied Master Template | Phase 2/3 docs vault restructuring | `docs/07-operations/verification-guide.md` | Revert via git history |
