---
title: "Backend File Converter Workers & Generators"
type: module
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "Acklet File Converter Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/image-converter/README]]"
  - "[[01-overview/tech-stack]]"
depends_on:
  - "[[03-modules/backend-core]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
tags: [module, file-converter, rabbitmq, workers, generators, libreoffice, pdfbox, poi]
---

# Backend File Converter Workers & Generators

## 1. Basic Information
- **Summary:** RabbitMQ-driven asynchronous conversion pipeline, retry/dead-letter topology, format conversion registry, and pure-Java + LibreOffice document generators powering Acklet's cloud File Converter.
- **Purpose:** Offloads heavy document, PDF, spreadsheet, office, and image conversions into isolated worker queues with bounded retries and consistent error mapping.
- **Scope:** Covers `backend/file-converter/` (`queue/`, `generators/`, `registry/conversions.json`) and the integrated `server/acklet/src/main/java/com/code/acklet/converter/` engines, controllers, and workers.
- **Entry Point / URL:** REST controllers `ConversionController` & `FileConverterJobController` under [[03-modules/backend-core]]; conversion catalog [conversions.json](../../backend/file-converter/registry/conversions.json); indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `backend-file-converter-workers`
  - `surface:` `tools` / `acklet`
  - `execution_mode:` `cloud`
  - `code_roots:` `backend/file-converter/`, `server/acklet/src/main/java/com/code/acklet/converter/`
- **Architecture & Component Map:**
  - **RabbitMQ Exchanges & Queues ([ConverterQueueConstants.java](../../backend/file-converter/queue/ConverterQueueConstants.java), [RabbitMqConverterConfig.java](../../backend/file-converter/queue/RabbitMqConverterConfig.java)):**
    - Exchanges: `fc.convert` (direct), `fc.retry` (direct), `fc.dlq.exchange` (direct).
    - **4 Worker Queues:** `fc.convert.office` (`OfficeConversionWorker`), `fc.convert.pdf` (`PdfConversionWorker`), `fc.convert.image` (`ImageConversionWorker`), `fc.convert.text` (`TextConversionWorker`), sharing `BaseConversionWorker`, `ConversionMessageProducer`, `ConversionTaskMessage`, and `ConverterErrorMapper`.
    - **Retry & DLQ Topology:** Failed tasks dead-letter to `fc.retry.5s` (`5s` TTL) -> `fc.retry.30s` (`30s`) -> `fc.retry.120s` (`120s`), routing back to `fc.convert` up to `MAX_RETRIES = 3` before entering `fc.dlq`.
  - **Document Generators (`backend/file-converter/generators/`):**
    - `PdfStructureClient`, `PdfboxImageGenerator`, `DocxGenerator`, `DocGenerator`, `PptxGenerator`, `XlsxGenerator`, `CsvGenerator`, `HtmlGenerator`, `MarkdownGenerator`, `TxtGenerator`, `GenerationResult`, and `model/PdfDocumentModel`.
  - **Integrated Engines (`server/acklet/.../converter/engine/`):**
    - `FileConverterEngine`, `EngineRegistry`, `JodConverterEngine` / `JodConverterService` (LibreOffice), `PdfBoxEngine`, `PoiCsvEngine`, `SpreadsheetConversionEngine`, `BatikEngine` (SVG), `ImageIoEngine`, `ImageDocumentEngine`, `TextDocumentEngine`, `JacksonEngine`, `SemanticJsonDetector`, `GeoConverter`, `IcsConverter`, `ZipPacker`, `StructureAnalyzer`.
    - Library choices and license/fidelity tradeoffs follow [[04-decisions/ADR-004-java-conversion-library-evaluation]].
- **Interfaces, APIs & Data Model:**
  - `ConversionTaskMessage`: carries job ID, source/target formats, options, storage path, and retry count.
  - `registry/conversions.json`: declarative registry of supported source-to-target conversion pairs and engine bindings.
  - `ConversionController` & `FileConverterJobController`: handle single/batch conversion submissions, job status polling, and archive downloads (`BatchJob`, `ConversionJob`, `FileJobItem`).
- **Dependencies & Licensing:**
  - Spring AMQP / RabbitMQ `3.13-management-alpine`, JODConverter `4.4.9`, Apache PDFBox, Apache POI, Apache Batik, Jackson `2.18.2`.
- **Design System, Accessibility & Responsive Constraints:**
  - Emits structured progress and `ConverterErrorResponse` payloads consumed by [[02-features/file-converter/README]].
- **Security, Privacy & Performance:**
  - `ConverterValidator` enforces format/magic-byte checks and `PageRangeParser` bounds; transient job files are cleaned after job TTL expiration.
  - `RabbitMqConverterConfig` uses `@ConditionalOnClass(RabbitTemplate.class)` so the backend can still boot in minimal test profiles.

## 3. Goals
- Process office, PDF, image, and text conversions asynchronously without blocking HTTP request threads.
- Recover automatically from transient LibreOffice/worker failures via 3-tier TTL retry queues (`5s`, `30s`, `120s`) before dead-lettering.

## 4. What We Have Done
- `2026-11-13` — Built RabbitMQ multi-queue worker topology (`office`, `pdf`, `image`, `text`), retry TTL queues, DLQ, and Java document generators.
- `2026-12-09` — Created module doc mapping `backend/file-converter/` alongside `server/acklet/.../converter/`.

## 5. What Remains
- Deduplicate or clarify build-time packaging between standalone `backend/file-converter/` and `server/acklet/src/main/java/com/code/acklet/converter/` (both currently hold `queue/` and `generators/` files).

## 6. What We Need To Do
- Verify whether `backend/file-converter/` is a staging/mirror module or an active Maven sub-module, and consolidate or link it cleanly in `pom.xml`.
- Add integration tests using Testcontainers RabbitMQ for `fc.retry.*` -> `fc.dlq` backoff behavior.

## 7. What Can We Enhance
- Publish per-queue depth and worker latency metrics to Actuator/Prometheus for autoscaling LibreOffice worker replicas.

## 8. Future Plans
- Run `backend/file-converter/` workers as an isolated container service with dedicated LibreOffice concurrency limits.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created module doc for RabbitMQ conversion workers, generators, and `conversions.json` | Phase 2 vault creation & codebase mapping | `docs/03-modules/backend-file-converter-workers.md` | Delete `docs/03-modules/backend-file-converter-workers.md` |
