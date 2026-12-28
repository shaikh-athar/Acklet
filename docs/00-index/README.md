---
title: "Acklet Knowledge Vault — Root Index & Blueprint"
type: overview # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-16
owner: "vault-architect"
related:
  - "[[00-index/features-map]]"
  - "[[00-index/features-moc]]"
  - "[[00-index/modules-moc]]"
  - "[[00-index/decisions-moc]]"
  - "[[00-index/operations-moc]]"
  - "[[05-changelog/CHANGELOG]]"
  - "[[06-templates/master-template]]"
  - "[[08-archive/README]]"
depends_on: []
tags:
  - acklet
  - index
  - moc
  - vault
---

# Acklet Knowledge Vault — Root Index & Blueprint

## 1. Basic Information
- **Summary:** Single Obsidian vault root (`/Users/ayaz/Acklet/docs/`) organizing all product, feature, module, decision, operational, and archived documentation for the Acklet monorepo.
- **Purpose:** Eliminate the legacy dual-root split (`docs/` vs `Acklet Vault/`), enforce zero orphan documentation, and give engineers and agents one canonical navigation entry point.
- **Scope:** Platform-wide Maps of Content (MOCs), core architecture/strategy overviews, 17 live tool suites (20 `TOOL_REGISTRY` IDs), shared frontend/backend modules, ADRs, changelogs, templates, operations, and read-only historical archives.

## 2. Advanced Information
### 2.1 Maps of Content (MOCs)
- [[00-index/features-map]] — Cross-cutting platform features map (Feedback, Share, Login, Translate, Ecosystem Suggestions).
- [[00-index/features-moc]] — All 17 active tool folders (`02-features/`) covering 20 live `TOOL_REGISTRY` tools.
- [[00-index/modules-moc]] — Shared packages, portal, hub, cross-cutting UI systems, Spring Boot core, and RabbitMQ workers (`03-modules/`).
- [[00-index/decisions-moc]] — Platform architecture overview and all Architecture Decision Records (`04-decisions/`).
- [[00-index/operations-moc]] — Local setup, build configuration, 3-tier verification, performance, OAuth integrations, licensing, and spikes (`07-operations/`).

### 2.2 Vault Directory Blueprint (9 Folders + `.obsidian/`)
| Folder | Role | Key Entry Points |
|---|---|---|
| `00-index/` | Navigation MOCs & vault blueprint | [[00-index/README]], [[00-index/features-map]], [[00-index/features-moc]], [[00-index/modules-moc]], [[00-index/decisions-moc]], [[00-index/operations-moc]] |
| `01-overview/` | Vision, strategy, UX, architecture, tech stack, glossary | [[01-overview/product-constitution]], [[01-overview/product-strategy]], [[01-overview/business-and-growth]], [[01-overview/ux-and-brand]], [[01-overview/architecture-overview]], [[01-overview/engineering-principles]], [[01-overview/tech-stack]], [[01-overview/glossary]] |
| `02-features/` | 17 active tool folders (20 live tools) | [[00-index/features-moc]] |
| `03-modules/` | Frontend packages, UI systems, portal & backend modules | [[00-index/modules-moc]], [[00-index/features-map]] |
| `04-decisions/` | Architecture Decision Records (`ADR-001`..`ADR-009`) | [[00-index/decisions-moc]] |
| `05-changelog/` | Vault & system change log | [[05-changelog/README]], [[05-changelog/CHANGELOG]] |
| `06-templates/` | Authoring standards & Master Template | [[06-templates/master-template]], [[06-templates/adr-template]], [[06-templates/tool-structure-guide]] |
| `07-operations/` | Setup, build, verification, performance, integrations, spikes | [[00-index/operations-moc]] |
| `08-archive/` | Retired, superseded, and merged-source provenance | [[08-archive/README]], [[08-archive/migration-log]] |

### 2.3 Platform Architecture & Surface Isolation
Acklet enforces strict surface boundaries across code and documentation:
1. **`tools`:** Standalone Angular 22 tool apps (`client/apps/tool-*`) and `tools-hub` (`client/apps/tools-hub/`), consuming `@acklet/tool-shell`, `@acklet/tool-registry`, `@acklet/shared`, and `@acklet/audio`. Never import portal (`client/src/`) services or styles.
2. **`acklet`:** Main Acklet portal (`client/src/`), workspace, auth/GitHub flows, and Spring Boot backend (`server/acklet/`).
3. **`shared`:** Workspace packages (`client/packages/*`), design tokens (`tokens.css`), and shared Helm/Spartan primitives.
4. **`meta`:** Verification scripts (`scripts/`), E2E runner (`tests/run_e2e.py`), build/proxy config, agent rules ([docs-change-tracking.md](../../.agents/rules/docs-change-tracking.md)), and this documentation vault (`docs/`).

## 3. Goals
- Keep 100% of documentation reachable from `00-index/` with zero orphan files, zero broken links, and zero hard-deleted `.md` history.

## 4. What We Have Done
- `2026-12-09` — Consolidated 250 legacy paths into the unified 9-folder Obsidian vault at `/Users/ayaz/Acklet/docs/` and established the 5 MOCs in `00-index/`.
- `2026-12-09` — Added agent documentation and change-tracking rule at [docs-change-tracking.md](../../.agents/rules/docs-change-tracking.md) and cross-linked it from `.agents/AGENTS.md`, `00-index/README.md`, and [[05-changelog/README]].

## 5. What Remains
- Keep `00-index/` MOCs updated whenever new tools, modules, ADRs, or operational runbooks are introduced.

## 6. What We Need To Do
- Follow [docs-change-tracking.md](../../.agents/rules/docs-change-tracking.md) on every task: create new docs from [[06-templates/master-template]] and log all updates in [[05-changelog/CHANGELOG]] and each doc's `## 9. Change History`.

## 7. What Can We Enhance
- Add an automated link/frontmatter/orphan check into `scripts/verify.mjs` for CI enforcement.

## 8. Future Plans
- Expand tool docs as new `client/apps/tool-*` apps graduate into `TOOL_REGISTRY`.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created root vault blueprint and linked all 9 vault areas | Phase 2 vault restructuring | `00-index/README.md` | Restore pre-Phase-2 structure via `08-archive/migration-log.md` |
| 2026-12-09 | Cross-linked mandatory agent documentation & change-tracking rule | Enforce same-task docs & changelog updates across agent runs | `.agents/rules/docs-change-tracking.md`, `.agents/AGENTS.md`, `docs/00-index/README.md`, `docs/05-changelog/README.md`, `docs/05-changelog/CHANGELOG.md` | Remove cross-link bullets/rows and restore prior `00-index/README.md` revision |
| 2026-12-16 | Linked [[00-index/features-map]] and updated `ADR-009` reference | Index cross-cutting platform feature docs | `docs/00-index/README.md` | Remove `features-map` link and revert `ADR-009` range |
