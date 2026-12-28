---
title: "ADR-NNN: <Decision Title>"
type: decision # feature | module | decision | overview | operations | changelog
status: planned # planned | in-progress | done | deprecated
created: YYYY-MM-DD
last_updated: YYYY-MM-DD
owner: "<team-or-maintainer>"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
depends_on: []
tags:
  - acklet
  - decision
  - adr
---

# ADR-NNN: <Decision Title>

## 1. Basic Information
- **Decision Status:** Proposed | Accepted | Superseded
- **Context & Summary:** Concise plain-language summary of the architectural question and decision.
- **Scope:** Affected features, modules, or platform surfaces (`tools | acklet | shared | meta`).

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen):* Summary, pros, cons.
  2. *Option B (Rejected):* Summary and concrete reason rejected.
- **Consequences & Trade-offs:** Positive outcomes, constraints introduced, and migration impact.
- **Code & Config Affected:** Exact file paths, packages, or migrations impacted.

## 3. Goals
- Key technical, product, UX, or licensing criteria this decision satisfies.

## 4. What We Have Done
- `YYYY-MM-DD` — Decision recorded / prototype or code implementation completed.

## 5. What Remains
- Follow-up cleanups, doc updates, or deprecation removals still pending.

## 6. What We Need To Do
- Concrete action items to finish rollout or enforcement.

## 7. What Can We Enhance
- Non-blocking refinements or future automation checks.

## 8. Future Plans
- Conditions under which this decision should be revisited or superseded.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| YYYY-MM-DD | Initial ADR created | Phase 2/3 architecture documentation | `04-decisions/ADR-NNN-*.md` | Archive ADR and restore prior behavior |
