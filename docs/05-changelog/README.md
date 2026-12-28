---
title: "Acklet Changelog Policy & Format Guide"
type: changelog # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-09
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[05-changelog/CHANGELOG]]"
  - "[[06-templates/master-template]]"
depends_on:
  - "[[00-index/README]]"
tags:
  - acklet
  - changelog
  - policy
---

# Acklet Changelog Policy & Format Guide

## 1. Basic Information
- **Summary:** Defines the mandatory format and update policy for tracking cross-system and documentation changes in [[05-changelog/CHANGELOG]].
- **Purpose:** Ensure every feature, module, architectural, or vault update records *what* changed, *why* it changed, which docs were updated, and exact *revert steps*.
- **Scope:** Platform-wide change log ([[05-changelog/CHANGELOG]]) and Section 9 (`## 9. Change History`) inside every document built from [[06-templates/master-template]], linked from [[00-index/README]].

## 2. Advanced Information
### 2.1 Mandatory Table Format
Every entry in [[05-changelog/CHANGELOG]] MUST use these exact six columns (newest entries at the top):

```markdown
| YYYY-MM-DD | Feature/Module | What changed | Why (requirement) | Docs updated | Revert steps |
|---|---|---|---|---|---|
```

- **`YYYY-MM-DD`:** ISO-8601 date of the change.
- **`Feature/Module`:** Canonical `TOOL_REGISTRY` slug, `03-modules/` name, or `Vault / Platform`.
- **`What changed`:** Concise, concrete summary of behavior, schema, routing, or doc change.
- **`Why (requirement)`:** Requirement, bug fix, audit finding, or ADR link (e.g., [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]).
- **`Docs updated`:** Obsidian wikilinks or relative paths under `docs/` updated in the same change.
- **`Revert steps`:** Exact git, migration, config, or doc rollback instructions.

### 2.2 When to Log & Required Details
Governed by [docs-change-tracking.md](../../.agents/rules/docs-change-tracking.md):
1. Any code, schema, endpoint, routing, or configuration change (updated in the same task, never later).
2. Any ADR accepted or superseded under `04-decisions/` (append old decision context rather than overwriting).
3. Any vault reorganization, archival (`08-archive/`), or revert action (append a new revert row; never delete history).
4. In addition to the 6 table columns above, each change record (across [[05-changelog/CHANGELOG]] and the affected doc's Section 9) should capture **date**, **what changed**, **cause/requirement**, **previous behavior**, **files affected**, **revert steps**, and **related docs** (`[[wikilinks]]`).

## 3. Goals
- Maintain a single, auditable, reversible timeline of system and documentation changes.

## 4. What We Have Done
- `2026-12-09` — Defined the 6-column changelog standard and launched [[05-changelog/CHANGELOG]].
- `2026-12-09` — Linked [docs-change-tracking.md](../../.agents/rules/docs-change-tracking.md) and documented the mandatory same-task update and revert rules.

## 5. What Remains
- Enforce changelog updates in PR reviews and agent documentation rules.

## 6. What We Need To Do
- Keep [[05-changelog/CHANGELOG]] updated alongside Section 9 of affected `02-features/` or `03-modules/` docs.

## 7. What Can We Enhance
- Add a lightweight check verifying `last_updated` matches the latest changelog row when feature docs change.

## 8. Future Plans
- Split annual archive slices (`CHANGELOG-2026.md`) if the table grows beyond ~250 rows.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created changelog policy and table specification | Phase 2 vault restructuring | `05-changelog/README.md` | Remove file if reverting vault structure |
| 2026-12-09 | Cross-linked `.agents/rules/docs-change-tracking.md` and added required change-entry details | Align changelog policy with agent documentation rule | `.agents/rules/docs-change-tracking.md`, `docs/05-changelog/README.md`, `docs/05-changelog/CHANGELOG.md` | Revert `05-changelog/README.md` Section 2.2/4/9 edits |
