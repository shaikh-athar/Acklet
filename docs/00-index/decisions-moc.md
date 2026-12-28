---
title: "Architecture & Decisions Map of Content (MOC)"
type: overview # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-09
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[01-overview/architecture-overview]]"
  - "[[04-decisions/README]]"
depends_on:
  - "[[00-index/README]]"
tags:
  - acklet
  - moc
  - decisions
  - adr
---

# Architecture & Decisions Map of Content (MOC)

## 1. Basic Information
- **Summary:** Index of Acklet's high-level platform architecture and all Architecture Decision Records (ADRs) under `04-decisions/`.
- **Purpose:** Make every architectural, licensing, routing, and scope decision discoverable from [[00-index/README]] so superseded patterns are never reintroduced.
- **Scope:** [[01-overview/architecture-overview]], [[04-decisions/README]], and `ADR-001` through `ADR-008`.

## 2. Advanced Information
### 2.1 Architecture Foundation
- [[01-overview/architecture-overview]] — Monorepo boundaries, surface isolation, portal/hub/tool-shell topology, and backend stack overview.
- [[04-decisions/README]] — ADR numbering, status lifecycle, and authoring rules ([[06-templates/adr-template]]).

### 2.2 Architecture Decision Records (`04-decisions/`)

| ADR | Decision | Status | Primary Impact |
|---|---|---|---|
| [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]] | Replace `/tools/app/:id` sandbox with `<slug>.acklet.com` subdomains + same-origin audio exception | Superseded by ADR-009 (host layout) | [[03-modules/subdomain-routing]], [[02-features/audio-tools/README]] |
| [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]] | Retire AirVault route (`/tools/app/airvault` -> `/tools/clipboard`) & archive `airvault/` docs | Accepted | [[02-features/online-clipboard/README]], `08-archive/tools/airvault/` |
| [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] | Reject GPLv3 `libimagequant` / GPLv2 `gifsicle`; standardize on MIT/BSD WASM & pure-TS codecs | Accepted | [[02-features/image-compressor/README]], [[07-operations/third-party-notices-and-licenses]] |
| [[04-decisions/ADR-004-java-conversion-library-evaluation]] | Evaluation of Java imaging libraries (TwelveMonkeys, PDFBox, Commons Imaging, Batik) | Accepted | [[02-features/image-converter/README]], [[03-modules/backend-file-converter-workers]] |
| [[04-decisions/ADR-005-pdf-password-qpdf-wasm]] | Select `@mssio/qpdf-wasm` for PDF AES-256 protect/unlock (Item 5 spike) | Accepted | [[02-features/pdf-tools/README]], [[07-operations/spikes/pdf-password-spike-report]] |
| [[04-decisions/ADR-006-qr-generator-scope-removal]] | Formalize Oct 2026 removal of Batch QR, Brand Tab, and linear/radial gradients | Accepted | [[02-features/qr-generator/README]] |
| [[04-decisions/ADR-007-device-studio-architecture-decisions]] | Index of 18 Device Studio ADRs (media, audio, WebRTC/speed/IP, screen testing) | Accepted | [[02-features/device-studio/README]] |
| [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] | Unify all tools onto Acklet Blue + Spartan UI Helm (`@acklet/tool-shell`), retiring Cyan/Teal/Violet accents | Accepted | [[03-modules/design-system]], [[03-modules/tool-shell-and-registry]] |
| [[04-decisions/ADR-009-path-based-tools-host-migration]] | Migrate all tools from `<slug>.acklet.com` subdomains to path-based `tools.acklet.com/<slug>` with HTTP 301s and canonical hyphenated slugs | Accepted | [[03-modules/subdomain-routing]], [[03-modules/acklet-portal]], [[03-modules/backend-core]] |

## 3. Goals
- Preserve clear rationale for every irreversible or controversial technical choice so future contributors do not repeat rejected approaches.

## 4. What We Have Done
- `2026-12-09` — Extracted and indexed all 8 core ADRs from scattered audits, spikes, and tool changelogs.
- `2026-12-11` — Added [[04-decisions/ADR-009-path-based-tools-host-migration]] and marked `ADR-001` host topology superseded.

## 5. What Remains
- Add new ADRs (`ADR-009+`) whenever a major architectural or dependency trade-off is made.

## 6. What We Need To Do
- Reference relevant ADRs in Section 2 / Section 9 of feature and module docs.

## 7. What Can We Enhance
- Add superseded-by cross-links automatically if any ADR is replaced in the future.

## 8. Future Plans
- Record backend scaling and AI pipeline ADRs as those systems expand.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created Decisions MOC indexing architecture overview and `ADR-001`..`ADR-008` | Phase 2 vault restructuring | `00-index/decisions-moc.md` | Remove file if reverting vault structure |
| 2026-12-11 | Indexed `ADR-009` and marked `ADR-001` host topology superseded | Path-based `tools.acklet.com/<slug>` migration | `00-index/decisions-moc.md` | Revert commit updating `00-index/decisions-moc.md` |
