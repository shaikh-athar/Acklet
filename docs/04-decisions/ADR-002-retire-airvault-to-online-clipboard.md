---
title: "ADR-002: Retire AirVault and Redirect to Online Clipboard"
type: decision
status: done
created: 2026-10-20
last_updated: 2026-12-09
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[02-features/online-clipboard/README]]"
  - "[[03-modules/backend-core]]"
depends_on:
  - "[[04-decisions/README]]"
tags:
  - acklet
  - decision
  - adr
  - airvault
  - online-clipboard
---

# ADR-002: Retire AirVault and Redirect to Online Clipboard

## 1. Basic Information
- **Decision Status:** Accepted (recorded in [[04-decisions/README]] and indexed under [[00-index/decisions-moc]]).
- **Context & Summary:** AirVault began as a multi-device pairing, WebSocket sync, and file/clipboard transfer tool (`client/src/tools/airvault/`, `server/acklet/.../airvault/`), overlapping heavily with the cleaner standalone Online Clipboard (`clipboard`). Acklet retired AirVault from `TOOL_REGISTRY` and redirected `/tools/app/airvault` to `/tools/clipboard`.
- **Scope:** `tools` (`tool-online-clipboard`), `acklet` (`client/src/app/app.routes.ts`, `client/src/tools/airvault/`), `server` (`airvault` package, Flyway `V31`–`V44`, `V46`–`V50`), and `docs/08-archive/tools/airvault/`.

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — Retire AirVault & Consolidate on Online Clipboard):* Remove `airvault` from `TOOL_REGISTRY`, redirect `/tools/app/airvault` -> `tools/clipboard` in `client/src/app/app.routes.ts`, build dedicated `tool-online-clipboard` + `ClipboardController` (`V52__clipboard_storage.sql`, `V53__clipboard_versioning_and_revisions.sql`), and archive all 19 AirVault docs under `docs/08-archive/tools/airvault/`. Pros: single focused UX, clean `<ts-shell>` isolation, lower maintenance surface. Cons: legacy `airvault` Java package and `client/src/tools/airvault/` remain in repo until a dedicated cleanup pass.
  2. *Option B (Rejected — Maintain Both AirVault and Online Clipboard):* Keep two overlapping cross-device text/file sharing tools live. Rejected due to duplicated backend tables, user confusion, and double UI maintenance.
- **Consequences & Trade-offs:**
  - [[02-features/online-clipboard/README]] is the sole canonical cross-device text/link/file sharing tool (`clipboard.acklet.com`).
  - Existing bookmarks to `/tools/app/airvault` resolve cleanly via Angular Router redirect (`redirectTo: 'tools/clipboard'`).
  - Backend Flyway migrations `V31`–`V44` and `V46`–`V50` remain immutable in history; any future schema removal must use a forward migration (`V60+`).
- **Code & Config Affected:**
  - [client/src/app/app.routes.ts](../../client/src/app/app.routes.ts) (`{ path: 'tools/app/airvault', redirectTo: 'tools/clipboard', pathMatch: 'full' }`)
  - [client/apps/tool-online-clipboard/](../../client/apps/tool-online-clipboard/)
  - [client/src/tools/airvault/](../../client/src/tools/airvault/) (legacy unlinked directory)
  - `docs/08-archive/tools/airvault/` (19 archived docs)

## 3. Goals
- Eliminate product duplication between AirVault and Online Clipboard while preserving backward-compatible route redirects and historical documentation.

## 4. What We Have Done
- `2026-10-20` — Shipped `tool-online-clipboard` with `V52`–`V53` migrations and redirected `/tools/app/airvault` to `tools/clipboard`.
- `2026-12-09` — Archived all AirVault documentation to `docs/08-archive/tools/airvault/` and formalized `ADR-002`.

## 5. What Remains
- Decommission unused `client/src/tools/airvault/` source files and determine retention/deprecation timeline for `com.code.acklet.airvault` backend controllers ([[03-modules/backend-core]]).

## 6. What We Need To Do
- Audit `getAirVaultUrl()` references in environment config and legacy portal services to ensure no dead AirVault UI links remain.

## 7. What Can We Enhance
- Add an automated test in `app.routes.ts` spec confirming `/tools/app/airvault` redirects to `/tools/clipboard`.

## 8. Future Plans
- Write a forward Flyway migration dropping orphaned `airvault_*` tables only after confirming zero production traffic on `/api/*/airvault/*` endpoints.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `ADR-002` recording AirVault retirement to Online Clipboard | Phase 2/3 architecture decision log | `docs/04-decisions/ADR-002-retire-airvault-to-online-clipboard.md` | Restore AirVault entry in `TOOL_REGISTRY` and remove redirect |
