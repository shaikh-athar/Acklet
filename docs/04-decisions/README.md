---
title: "Architecture Decision Records (ADR Index)"
type: decision
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
  - "[[04-decisions/ADR-005-pdf-password-qpdf-wasm]]"
  - "[[04-decisions/ADR-006-qr-generator-scope-removal]]"
  - "[[04-decisions/ADR-007-device-studio-architecture-decisions]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[01-overview/architecture-overview]]"
tags:
  - acklet
  - decision
  - adr
  - index
---

# Architecture Decision Records (ADR Index)

## 1. Basic Information
- **Summary:** Central registry of Acklet's accepted, proposed, and historical Architecture Decision Records (ADRs).
- **Purpose:** Captures *why* significant platform, licensing, routing, UI, and tool-scope decisions were made, what alternatives were rejected, and how decisions affect [[01-overview/architecture-overview]].
- **Scope:** Platform-wide decisions in `04-decisions/` plus cross-references to feature-local ADRs (such as Device Studio's internal ADRs). Indexed by [[00-index/decisions-moc]].
- **Entry Point / URL:** [[00-index/decisions-moc]] and [adr-template.md](../06-templates/adr-template.md).

## 2. Advanced Information
- **Active Decision Registry:**

| ID | Decision Title | Status | Surface / Scope |
|---|---|---|---|
| `ADR-001` | [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]] | Accepted | `shared`, `tools`, `acklet` |
| `ADR-002` | [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]] | Accepted | `tools`, `acklet`, `server` |
| `ADR-003` | [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] | Accepted | `tools` (`image-compressor`, `file-converter`) |
| `ADR-004` | [[04-decisions/ADR-004-java-conversion-library-evaluation]] | Accepted | `tools` (`image-converter`) / `server` |
| `ADR-005` | [[04-decisions/ADR-005-pdf-password-qpdf-wasm]] | Proposed | `tools` (`pdf-tools`) |
| `ADR-006` | [[04-decisions/ADR-006-qr-generator-scope-removal]] | Accepted | `tools` (`qr-generator`) |
| `ADR-007` | [[04-decisions/ADR-007-device-studio-architecture-decisions]] | Accepted | `tools` (`device-studio`) |
| `ADR-008` | [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] | Accepted | `tools`, `shared` |

- **How New ADRs Are Added:** Copy [[06-templates/adr-template]], assign the next sequential `ADR-NNN`, add it to the table above and [[00-index/decisions-moc]], and record the change in [[05-changelog/CHANGELOG]].

## 3. Goals
- Preserve institutional context so future engineers never re-introduce rejected GPL codecs, legacy `/tools/app/:id` routes, or inconsistent UI accents.

## 4. What We Have Done
- `2026-12-09` — Established `04-decisions/` index and standardized `ADR-001` through `ADR-008` using the Master Template.

## 5. What Remains
- Add `ADR-009+` whenever upcoming Phase 3/4 initiatives (such as AI workflow orchestration or `@mssio/qpdf-wasm` activation) finalize architectural trade-offs.

## 6. What We Need To Do
- Reference relevant ADR IDs in PR descriptions and `02-features/*/README.md` `related:` fields.

## 7. What Can We Enhance
- Add an automated check verifying every `ADR-NNN-*.md` file is indexed here and in [[00-index/decisions-moc]].

## 8. Future Plans
- Periodically review `Proposed` ADRs (e.g., `ADR-005`) and promote them to `Accepted` or `Superseded` once implementation lands.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `04-decisions/README.md` ADR index | Phase 2/3 docs vault restructuring | `docs/04-decisions/README.md` | Archive index and restore prior flat docs |
