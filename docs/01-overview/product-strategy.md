---
title: "Acklet Product Strategy & Roadmap"
type: overview
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "Acklet Product Team"
related:
  - "[[00-index/README]]"
  - "[[00-index/features-moc]]"
  - "[[01-overview/business-and-growth]]"
depends_on:
  - "[[01-overview/product-constitution]]"
tags:
  - acklet
  - overview
  - strategy
  - roadmap
  - prd
---

# Acklet Product Strategy & Roadmap

## 1. Basic Information
- **Summary:** Defines Acklet's product definition, five strategic pillars, baseline platform PRD quality gates, and phased execution roadmap aligned with the 20 live tools in `TOOL_REGISTRY`.
- **Purpose:** Bridges the mission in [[01-overview/product-constitution]] to concrete product milestones, acceptance gates, and multi-tool workflows.
- **Scope:** Platform-wide strategy, baseline functional/non-functional requirements, and phase gates. Individual tool specs live under [[00-index/features-moc]].
- **Entry Point / URL:** Tools Hub at `https://tools.acklet.com` and portal at `https://acklet.com`.

## 2. Advanced Information
- **Product Definition & Five Strategic Pillars:**
  1. **Solutions (Foundation):** Focused, complete experiences—currently **20 live tools across 17 standalone frontend apps** (`audio-converter`, `audio-trimmer`, `barcode`, `clipboard`, `colorstudio`, `datalens`, `devicestudio`, `file-converter`, `image-converter`, `image-compressor`, `passport-photo`, `pdf-merge`, `pdf-split`, `pdf-compress`, `photo-metadata`, `qr`, `temp-email`, `timezone-converter`, `urlshortener`, `watermark-remover`).
  2. **Intelligence:** AI (`LangChain4j` + Mistral/Gemini) assists discovery, repository indexing, and validation while keeping user control explicit.
  3. **Productivity:** Reduce repeat work via saved history, favorites, collections, batch execution, and cross-tool handoffs (e.g., Audio Trimmer -> Audio Converter, QR Notes -> Online Clipboard).
  4. **Knowledge:** Concise, actionable explanations and FAQs inline with each tool without blocking immediate execution.
  5. **Ecosystem:** GitHub repository import pipeline, publisher workflow, and curated community contributions with central quality governance.
- **Baseline Platform Requirements (Platform PRD):**
  - **Discovery:** Intent-based search, categories, trending/featured discovery (`PublicDiscoveryController`).
  - **Execution:** Instant input validation, deterministic results, non-blocking loading/progress feedback, and actionable error recovery.
  - **Non-Functional Gates:** Sub-second client responsiveness, WCAG AA contrast (>= 4.5:1) in Light and Dark themes, keyboard navigation, zero server storage for client-mode tools, and versioned `/api/v1/*` backend contracts ([[03-modules/backend-core]]).
- **Phased Roadmap & Milestone Gates:**
  - **Phase 1 — Foundation (Shipped):** 20 live tools on subdomain/same-origin routing, unified `<ts-shell>` and Acklet Blue design system, Spring Boot core + R2/PostgreSQL/Redis/RabbitMQ infra.
  - **Phase 2 — Product Maturity (Active):** Portal workspace (`/workspace`), search/discovery polish, cross-tool handoffs, and documentation/testing parity ([[07-operations/verification-guide]]).
  - **Phase 3 — Intelligence & Connected Workflows (In Progress):** AI jobs (`ai` module), repository knowledge graph, and chained multi-step document/media pipelines.
  - **Phase 4 — Personal Workspace & Ecosystem (Planned):** Saved outputs, team collections, publisher marketplace review pipeline (`publisher` / `admin` moderation), and developer APIs.
  - **Gate Rule:** Every phase must pass product, UX, design, engineering, security, performance, and accessibility checks before expanding scope.

## 3. Goals
- Maintain 100% live readiness across all 20 registered tools with zero broken flows or unverified stubs.
- Drive repeat weekly usage through fast single-screen completion and seamless handoffs between related tools.

## 4. What We Have Done
- `2026-10-01` — Established initial Product Strategy, Roadmap, and Platform Requirements.
- `2026-11-18` — Reached 20 live tools across 17 standalone Angular apps with unified `TOOL_REGISTRY` and `<ts-shell>`.
- `2026-12-09` — Absorbed milestone gates from `Acklet Product Roadmap.md` and baseline PRD requirements from `Acklet Product Requirements.md` into this Master Template doc; linked [[00-index/README]].

## 5. What Remains
- Complete cross-tool workflow chaining between File Converter, PDF Tools, and Image Compressor.
- Ship full Workspace history/output persistence across cloud-backed tools.

## 6. What We Need To Do
- Prioritize missing verification coverage and mobile/responsive polish across remaining Phase 2 tools.
- Finalize Google Workspace production OAuth verification ([[07-operations/google-workspace-integration]]).

## 7. What Can We Enhance
- Surface context-aware "Next step" tool handoffs (e.g., Image Compressor -> File Converter) directly in tool completion states.

## 8. Future Plans
- Open curated third-party tool publishing via the GitHub Repository Import & Review pipeline ([[03-modules/acklet-portal]]) and expose public developer APIs.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-10-01 | Initial Product Strategy created | Define platform strategy and pillars | `docs/Acklet Vault/Acklet/product/Acklet Product Strategy.md` | Restore pre-Oct-1 notes |
| 2026-12-09 | Merged Roadmap & Requirements, aligned to 20 live `TOOL_REGISTRY` tools, applied Master Template | Phase 2/3 consolidation | `docs/01-overview/product-strategy.md` | Restore archived sources from `docs/08-archive/platform/` |
