---
title: "File Converter by Acklet"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/0-Requirements/requirements]]"
  - "[[02-features/file-converter/0-Requirements/features]]"
  - "[[02-features/file-converter/0-Requirements/format-matrix]]"
  - "[[02-features/file-converter/0-Requirements/api-contract]]"
  - "[[02-features/file-converter/1-Progress/implementation-log]]"
  - "[[02-features/file-converter/1-Progress/issues-and-fixes]]"
  - "[[02-features/file-converter/2-Implementation/component-tree]]"
  - "[[02-features/file-converter/2-Implementation/service-design]]"
  - "[[02-features/file-converter/2-Implementation/styling-guide]]"
  - "[[02-features/file-converter/2-Implementation/testing-strategy]]"
  - "[[02-features/file-converter/3-Reference/faq]]"
  - "[[02-features/file-converter/3-Reference/links]]"
  - "[[02-features/image-converter/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/backend-file-converter-workers]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[07-operations/google-workspace-integration]]"
  - "[[07-operations/verification-guide]]"
  - "[[08-archive/tools/file-converter/root-file-converter]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/backend-file-converter-workers]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - feature
  - file-converter
  - hybrid
  - rabbitmq
  - phase-12
---

# File Converter by Acklet

Part of [[00-index/features-moc]]. Runs inside [[03-modules/tool-shell-and-registry]] on [[03-modules/subdomain-routing]], backed by [[03-modules/backend-core]] and [[03-modules/backend-file-converter-workers]], and standardized on Acklet Blue per [[03-modules/design-system]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]. Companion image-to-image conversions live exclusively in [[02-features/image-converter/README]].

## 1. Basic Information
- **Summary:** Structure-aware, hybrid browser + server multi-format converter for documents, spreadsheets, presentations, structured data, calendars/geo, subtitles, contacts, and image-to-document packaging backed by a 222-pair capability registry.
- **Purpose:** Lets professionals and teams convert `PDF`, `DOCX`, `DOC`, `ODT`, `RTF`, `MD`, `HTML`, `EPUB`, `XLSX`, `XLS`, `ODS`, `CSV`, `TSV`, `PPTX`, `PPT`, `ODP`, `JSON`, `YAML`, `XML`, `GeoJSON`, `ICS`, `GPX`, `KML`, `VCF`, `SRT`, `VTT`, and `TXT` reliably with zero library-name leakage and honest corpus-tested pair routing.
- **Scope:**
  - **In scope:** 222-pair capability registry (`198` stable + `14` layout-reflow notice + `10` blocked `not_offered`), pure-Java `StructuredDocument` & `SpreadsheetWorkbook` IR engines, multi-image combine into `PDF`/`DOCX`/`PPTX`/`ODT`/`ODP`/`RTF`/`HTML`, RabbitMQ async workers + SSE streaming, in-app preview, inline rename sync, and Google Workspace handoff ([[07-operations/google-workspace-integration]]).
  - **Out of scope:** Image-to-image format conversions (owned exclusively by [[02-features/image-converter/README]] with zero pair overlap), `.doc` output generation (`not_offered`), audio/video transcoding, and password-cracking encrypted files.
- **Entry Point / URL:**
  - Canonical `TOOL_REGISTRY` slug: `file-converter` (aliases: `converter`, `document-converter`)
  - Subdomain: `https://file-converter.acklet.com` (local: `file-converter.localhost:4200`; direct routes `/tools/file-converter`, `/convert/:pair`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `file-converter`
  - `surface:` `tools`
  - `execution_mode:` `hybrid` (`Requires Backend: true` — Browser Web Workers for lightweight local pairs + Spring Boot / RabbitMQ workers for heavy document/spreadsheet/presentation/PDF pipelines)
  - `code_roots:`
    - Client: [`client/apps/tool-file-converter/`](../../../client/apps/tool-file-converter/README.md)
    - Backend API & Engines: [`server/acklet/src/main/java/com/code/acklet/converter/`](../../../server/acklet/src/main/java/com/code/acklet/converter/FileConverterJobController.java)
    - Queue Workers & Registry: [`backend/file-converter/registry/conversions.json`](../../../backend/file-converter/registry/conversions.json) & [`server/acklet/src/main/resources/conversions.json`](../../../server/acklet/src/main/resources/conversions.json)
    - Pure-Java IR: [`StructuredDocument.java`](../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/StructuredDocument.java)

### Hybrid Architecture & Queue Pipeline
- **Two Runtimes, One Registry:** A single capability registry (`/api/file-converter/capabilities`) governs both browser Web Worker conversions (`SRT ↔ VTT`, `VCF ↔ CSV`, lightweight image/text) and server RabbitMQ conversions (`fc.convert` direct exchange).
- **Queue Concurrency & Retry Topology ([[03-modules/backend-file-converter-workers]]):**
  - `fc.convert.office` (concurrency `2`), `fc.convert.pdf` (concurrency `4`), `fc.convert.image` (concurrency `8`), `fc.convert.text` (concurrency `8`).
  - Manual acknowledgments (`basicAck`) after output finalization; idempotent ack for `COMPLETED`/`CANCELLED`/`JobNotFoundException`.
  - Progressive retry TTLs: `fc.retry.5s` -> `fc.retry.30s` -> `fc.retry.120s` -> `fc.dlq` (Dead Letter Queue) on permanent failure or exhausted retries.
  - **Backpressure Throttling:** When `fc.convert.office` depth exceeds 20 pending items, requests fail fast with HTTP `503` (`Retry-After: 30`, `QUEUE_UNAVAILABLE`).
  - **Live Progress & Watchdog:** Streams via SSE (`GET /api/file-converter/jobs/{id}/events`) with polling fallback (`pollServerBatchJob`); client cancels stalled jobs silently after `>= 25s` no-progress / `>= 45s` total wait.
- **Core Capabilities (Phase 12):**
  - **39+ Pure-Java Document Pairs:** Shared `StructuredDocument` IR across `DOC`/`DOCX` (`BinaryDocReader`, `WordDocumentReader`, `OoxmlChartRasterizer`, `EmfRasterizer`), `ODT` (`OdtConversionAdapter`), `RTF`, `TXT` (`TxtConversionAdapter` with automatic prose cue segmentation for `SRT`/`VTT`), `MD`, `HTML`, `EPUB`, and `PPT`/`ODP` (`PresentationConversionAdapter`).
  - **37-Pair Spreadsheet & Fidelity Validation (Phases 10–12):** Canonical `SpreadsheetWorkbook` IR with `WorkbookFidelityValidator`, 3-color DFS formula dependency cycle detection, `1904` date windowing, `rightToLeft` support, `SXSSFWorkbook` streaming for 5,500+ row sheets, and multi-sheet `.xlsx` bridge for **Open in Google Sheets**.
  - **Semantic Data, Calendar, Geo & Contacts:** `JSON`/`YAML`/`XML` 9-target matrices (`SemanticJsonDetector`), `ICS -> CSV/JSON` (21-column RFC 4180 + `VTIMEZONE`), `GPX`/`KML -> GeoJSON/JSON/CSV`, `VCF -> CSV/JSON` (13-column vCard 2.1/3.0/4.0), plus validated post-conversion actions (`Add to Google Calendar`, `Import to Google Contacts`, `Open in Google Maps` / `geojson.io`).
  - **Image-to-Document & Multi-Image Combine:** `ImageDocumentEngine` converts 1 or multiple ordered images (`imageCombineMode: 'combine'`) into `PDF` (`native`/`a4`/`letter`), `DOCX`, `PPTX`, `ODT`, `ODP`, `RTF`, or `HTML`.
- **Dependencies, Design System & Security:**
  - Java stack evaluated in [[04-decisions/ADR-004-java-conversion-library-evaluation]] (Apache POI `5.3.0`, Apache PDFBox `3.0.3`, Jackson, JODConverter optional LibreOffice headless).
  - UI uses Acklet Blue (`#2563EB` / `#3B82F6`), `100dvh` sticky settings sidebar, `320ms`/`240ms` motion tokens ([[03-modules/motion-system]]), and zero technical library leakage.
  - Security & limits: `20` files/batch, `50 MB`/file server (`25 MB` browser), `50 MB` minimum free disk space, streaming SHA-256 (`computeSha256Streaming`), `SafeArchiveSupport` zip-bomb guard (`2,500` entries, `25 MB`/entry, `120 MB` total, `120:1` ratio, Zip Slip blocked), HTML XSS/SSRF sanitization, AES-256-GCM Redis OAuth tokens (`ACKLET_FC_SESSION`), and 1-hour file TTL (`jobTtlMinutes=60`).
- **Error Mapping (Zero Library Leakage):**
  - Permanent codes (`UNSUPPORTED_PAIR`, `CORRUPTED_FILE`, `ENCRYPTED_FILE`, `TOO_LARGE`, `OCR_FAILED`, `NO_SELECTABLE_TEXT`, `NO_TABLE_FOUND`, `INSUFFICIENT_CONTENT`, `NO_SUBTITLE_TIMESTAMPS`, `INVALID_WEBVTT`) guide users to remove or **Choose another format**.
  - Retryable codes (`TIMEOUT`, `ENGINE_BUSY`, `ENGINE_CRASHED`, `TEMP_IO`, `QUEUE_UNAVAILABLE`) surface card-only **Retry** with 2s cooldown.

### Directory Index
| Section | File | Description |
| :--- | :--- | :--- |
| **0-Requirements** | [[02-features/file-converter/0-Requirements/requirements]] | Functional & non-functional requirements, security bounds, and WCAG standards. |
| **0-Requirements** | [[02-features/file-converter/0-Requirements/features]] | Landing, workspace, customize modal, preview modal, platform open, and subtitle features. |
| **0-Requirements** | [[02-features/file-converter/0-Requirements/format-matrix]] | Complete 222-pair capability overview, pure-Java matrix, and magic bytes. |
| **0-Requirements** | [[02-features/file-converter/0-Requirements/api-contract]] | REST endpoints, SSE job events, rename/cancel contracts, and Google OAuth endpoints. |
| **1-Progress** | [[02-features/file-converter/1-Progress/implementation-log]] | Chronological milestones through Phase 12 (`2026-12-04`). |
| **1-Progress** | [[02-features/file-converter/1-Progress/issues-and-fixes]] | Root-cause fixes across worker queues, ODT/DOCX fidelity, subtitles, and preview UX. |
| **2-Implementation** | [[02-features/file-converter/2-Implementation/component-tree]] | Frontend standalone component hierarchy, signals, and navbar service integration. |
| **2-Implementation** | [[02-features/file-converter/2-Implementation/service-design]] | Client & backend architecture, RabbitMQ queues, document adapters, and validators. |
| **2-Implementation** | [[02-features/file-converter/2-Implementation/styling-guide]] | Acklet Blue tokens, dual-theme contrast, format icon colors, responsive grid, motion tokens. |
| **2-Implementation** | [[02-features/file-converter/2-Implementation/testing-strategy]] | Vitest unit suites, JUnit integration corpus tests, and `verify.mjs` checks. |
| **3-Reference** | [[02-features/file-converter/3-Reference/faq]] | Frequently asked questions on fidelity, subtitles, privacy, rename sync, and formats. |
| **3-Reference** | [[02-features/file-converter/3-Reference/links]] | Cross-links to companion tools, shared packages, and architecture docs. |
| **Archive** | [[08-archive/tools/file-converter/root-file-converter]] | Archived root spec merged into this hub. |

## 3. Goals
- Expose only corpus-verified (`tested`) pairs with zero overlapping pairs against [[02-features/image-converter/README]].
- Preserve document structure, formulas, charts, media, and subtitle cues cleanly without exposing internal library names.
- Enforce automatic 1-hour server artifact expiry (`jobTtlMinutes=60`) and resilient queue recovery.

## 4. What We Have Done
- `2026-11-29` — Completed Phases 1–9: 222-pair registry sync, pure-Java `StructuredDocument` IR (39+ pairs), RabbitMQ retry/DLQ topology, Google Workspace OAuth handoff, and inline SVG format icons.
- `2026-12-02` — Completed Phases 10–12: 37-pair `SpreadsheetWorkbook` pipeline + `WorkbookFidelityValidator`, streaming `SRT`/`VTT`, `VCF -> CSV/JSON`, 14-pair `ICS`/`GPX`/`KML`, and multi-image combine.
- `2026-12-09` — Consolidated archived `root-file-converter.md` operational/format notes into `02-features/file-converter/README.md`, fixed `Requires Backend: true`, synced Phase 12 metadata, and fixed all relative links across all 13 docs.

## 5. What Remains
- Expand E2E browser regression coverage for multi-image combine ordering and Google Workspace consent mocks in `tests/run_e2e.py`.
- Monitor LibreOffice headless optional fallback latency vs pure-Java `StructuredDocumentRenderer` on large `PPTX`/`ODP` decks.

## 6. What We Need To Do
- Keep `server/acklet/src/main/resources/conversions.json` and `backend/file-converter/registry/conversions.json` byte-identical in CI checks ([[07-operations/verification-guide]]).
- Run `node scripts/verify.mjs -B` after any `tool-file-converter` or `converter` Java package edits.

## 7. What Can We Enhance
- Add chunked multipart upload resume for 30–50 MB files on high-latency mobile connections.
- Surface per-file progress percentages inside the batch queue card footer.

## 8. Future Plans
- Evaluate scoped OCR pipeline (`IMAGE -> TXT`) behind explicit `OCR_FAILED` guardrails in a dedicated backend worker queue.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Merged `root-file-converter.md` notes, fixed `Requires Backend: true`, synced Phase 12 metadata, converted all 13 files to 9-key frontmatter + Obsidian wikilinks, fixed relative path depths | Docs vault restructuring (Stage B) | `docs/02-features/file-converter/**` | `git checkout -- docs/02-features/file-converter/` |
| 2026-12-04 | Completed Phase 12 `WorkbookFidelityValidator`, streaming subtitles, `VCF -> JSON`, and `ICS/GPX/KML` | Phase 10–12 fidelity & matrix expansion | `server/acklet/.../converter/*`, `client/apps/tool-file-converter/*` | Revert Phase 10–12 commits |
