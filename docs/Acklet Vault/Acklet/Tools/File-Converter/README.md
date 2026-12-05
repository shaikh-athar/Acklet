---
tool: File Converter
phase: 9
last-updated: 2026-11-29
status: Complete
---

# File Converter by Acklet

**File Converter** is Acklet's structure-aware, multi-format document, spreadsheet, presentation, data, subtitle, contact, and image conversion workspace. It combines a clean, unified Acklet Blue studio interface with a hybrid browser + RabbitMQ server conversion pipeline backed by a 222-pair capability registry.

---

## Tool Identity & Routing

- **Tool Name**: File Converter
- **Tool Slugs**: `file-converter` (alias: `converter`)
- **Category**: Converters (`Converters`)
- **Accent Token**: Acklet Blue (`--tool-accent`, `#2563EB` light / `#3B82F6` dark, hue `221`)
- **Subdomain**: `https://file-converter.acklet.com` (`http://file-converter.localhost:4200`)
- **Direct Routes**: `/tools/file-converter`, `/convert/:pair`
- **Client Root**: [client/apps/tool-file-converter/](../../../../../client/apps/tool-file-converter/)
- **Backend Root**: [server/acklet/src/main/java/com/code/acklet/converter/](../../../../../server/acklet/src/main/java/com/code/acklet/converter/)
- **Registry Sources**: [server/acklet/src/main/resources/conversions.json](../../../../../server/acklet/src/main/resources/conversions.json) & [backend/file-converter/registry/conversions.json](../../../../../backend/file-converter/registry/conversions.json)
- **Status**: **Complete / Production Active**

---

## Key Capabilities

- **222-Pair Registry & Honest Routing**: Exposes only `tested` pairs in target dropdowns (198 stable + 14 layout-reflow notice pairs, 10 blocked `not_offered` including `.doc` output targets).
- **High-Fidelity Pure-Java Document Pipeline**: Shared [StructuredDocument.java](../../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/StructuredDocument.java) intermediate model across `DOC`/`DOCX` (`BinaryDocReader`, `WordDocumentReader`, `OoxmlChartRasterizer`, `EmfRasterizer`), `ODT` (`OdtConversionAdapter`), `RTF`, `TXT` (`TxtConversionAdapter` including `SRT`/`VTT`), `MD`, `HTML`, and `EPUB`.
- **Two-Panel Studio Workspace**: Minimal landing hero (`RotatingHeadingComponent` + source dropdown + popular conversions), 4-column card grid (`app-file-card`) with inline rename & custom SVG/Lucide icons, sticky right settings sidebar (`ConversionSettingsComponent`), and per-file Customize modal (`CustomizeModalComponent`).
- **In-App Preview & Platform Handoff**: Preview modal supporting inline PDF, images, sandboxed HTML, Markdown, TXT, and clean document/subtitle fallback cards, plus preview inline rename and Google-only Docs/Sheets/Slides/Drive handoff (`ACKLET_FC_SESSION`).
- **Resilient Queue & Privacy**: RabbitMQ queues (`fc.convert.*`, `fc.retry.*`, `fc.dlq`), stall cancellation watchdog, zero library-name leakage, and automatic 1-hour output cleanup (`jobTtlMinutes=60`).

---

## Directory Index

| Section | File | Description |
| :--- | :--- | :--- |
| **0-Requirements** | [requirements.md](0-Requirements/requirements.md) | Functional & non-functional requirements, security bounds, and WCAG standards. |
| **0-Requirements** | [features.md](0-Requirements/features.md) | Landing, workspace, customize modal, preview modal, platform open, and subtitle features. |
| **0-Requirements** | [format-matrix.md](0-Requirements/format-matrix.md) | Complete 222-pair capability overview, 39+ pure-Java document matrix, and magic bytes. |
| **0-Requirements** | [api-contract.md](0-Requirements/api-contract.md) | REST endpoints, SSE job events, rename/cancel contracts, and Google OAuth endpoints. |
| **1-Progress** | [implementation-log.md](1-Progress/implementation-log.md) | Chronological milestones and engineering updates through November 2026. |
| **1-Progress** | [issues-and-fixes.md](1-Progress/issues-and-fixes.md) | Root-cause fixes across worker queues, ODT/DOCX fidelity, subtitles, and preview UX. |
| **2-Implementation** | [component-tree.md](2-Implementation/component-tree.md) | Frontend standalone component hierarchy, signals, and navbar service integration. |
| **2-Implementation** | [service-design.md](2-Implementation/service-design.md) | Client & backend architecture, RabbitMQ queues, document adapters, and validators. |
| **2-Implementation** | [styling-guide.md](2-Implementation/styling-guide.md) | Acklet Blue tokens, dual-theme contrast, format icon colors, responsive grid, motion tokens. |
| **2-Implementation** | [testing-strategy.md](2-Implementation/testing-strategy.md) | Vitest unit suites, JUnit integration corpus tests, and `verify.mjs` checks. |
| **3-Reference** | [faq.md](3-Reference/faq.md) | Frequently asked questions on fidelity, subtitles, privacy, rename sync, and formats. |
| **3-Reference** | [links.md](3-Reference/links.md) | Relative cross-links to companion tools, shared packages, and architecture docs. |
