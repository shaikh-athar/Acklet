---
title: "File Converter — Service Design & Backend Architecture"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/0-Requirements/api-contract]]"
  - "[[02-features/file-converter/0-Requirements/format-matrix]]"
  - "[[02-features/file-converter/2-Implementation/component-tree]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/backend-file-converter-workers]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/backend-file-converter-workers]]"
tags:
  - feature
  - file-converter
  - service-design
---

# File Converter — Service Design & Backend Architecture

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[03-modules/backend-core]] · [[03-modules/backend-file-converter-workers]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## 1. End-to-End Pipeline

```text
Browser UI (ConverterComponent + ConverterService)
  ├── Local Browser Runtime (Images, SVG, SRT↔VTT, VCF↔CSV via Web Workers / Canvas)
  └── Backend API (FileConverterJobController -> FileConverterJobService)
        │
        ├── RabbitMQ Exchange (fc.convert)
        │     ├── fc.convert.office (concurrency: 2)
        │     ├── fc.convert.pdf    (concurrency: 4)
        │     ├── fc.convert.image  (concurrency: 8)
        │     └── fc.convert.text   (concurrency: 8)
        │           └── Retry TTLs (5s -> 30s -> 120s) -> fc.dlq
        │
        ├── Conversion Engines
        │     ├── JODConverterEngine (optional LibreOffice headless)
        │     ├── BaseStructureConversionEngine -> StructuredDocument IR
        │     │     ├── WordDocumentReader / BinaryDocReader / EmfRasterizer / OoxmlChartRasterizer
        │     │     ├── OdtConversionAdapter / RtfConversionAdapter / TxtConversionAdapter
        │     │     ├── MarkdownConversionAdapter / HtmlConversionAdapter / EpubConversionAdapter
        │     │     └── StructuredDocumentRenderer (DOCX, ODT, RTF, PDF, HTML, MD, TXT, SRT, VTT)
        │     └── PdfBoxEngine (PDF <-> PNG/JPG/TXT, PPTX -> PNG/JPG)
        │
        ├── ConverterValidator (non-empty text >= 80%, table rows >= 1, RTF iterative brace scan)
        └── PlatformOpenService + PlatformTokenStore (Google OAuth + AES-256-GCM Redis tokens)
```

---

## 2. Backend Modules

### Core Job & Queue Layer
- [FileConverterJobController.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/FileConverterJobController.java): Handles uploads, `fileTargets`, SSE streams, inline renames (`PATCH /rename`, `?filename=`), and task/job cancellations.
- [FileConverterJobService.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/FileConverterJobService.java): Stages temporary workspace files with streaming SHA-256 checks (`computeSha256Streaming`), free-space enforcement (`50 MB`), 1-hour expiry (`jobTtlMinutes=60`), and job timeouts (`timeout-seconds=45`).
- [BaseConversionWorker.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/queue/BaseConversionWorker.java) & [RabbitMqConverterConfig.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/queue/RabbitMqConverterConfig.java): `prefetchCount=1`, `defaultRequeueRejected=false`, idempotent ack for completed/cancelled/missing jobs (`JobNotFoundException`), and clean retry routing.

### Pure-Java Structured Document Layer (`engine/doc/`)
- [StructuredDocument.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/StructuredDocument.java) & [StructuredDocumentRenderer.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/StructuredDocumentRenderer.java): Shared AST representing headings, styled runs (font family, size, color, highlight, bold/italic/underline/strike/code, links), ordered/unordered lists, blockquotes, tables (cell shading, column widths), and normalized PNG/JPEG media.
- [WordDocumentReader.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/WordDocumentReader.java) & [BinaryDocReader.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/BinaryDocReader.java): Parse `.docx` and legacy OLE2 `.doc` streams, delegating vector/chart media to `EmfRasterizer` and `OoxmlChartRasterizer`.
- [OdtConversionAdapter.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/OdtConversionAdapter.java): Parses OpenDocument style inheritance, tables, `Object */content.xml` charts (`OoxmlChartRasterizer.rasterizeOdfChartXmlToPng`), and `Pictures/*` media.
- [TxtConversionAdapter.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/TxtConversionAdapter.java): Handles encoding detection, multi-script PDF/document output, and both timestamped and automatic prose cue generation for `SRT`/`VTT`.
- [SafeArchiveSupport.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/doc/SafeArchiveSupport.java): Guards ZIP reading against Zip Slip (`..`) and zip bombs (`2,500` entries, `25 MB`/entry, `120 MB` total, `120:1` ratio).

### Semantic Structured Data Layer (`engine/`)
- [SemanticJsonDetector.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/SemanticJsonDetector.java): Shared recursive entity discovery, camelCase/snake_case key normalization, synonym/compositional/fuzzy matching, value-shape validation, and confidence scoring across mixed JSON schemas.
- [IcsSemanticConverter.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/IcsSemanticConverter.java), [GeoJsonSemanticConverter.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/GeoJsonSemanticConverter.java), [VcfSemanticConverter.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/VcfSemanticConverter.java), and [JsonTargetAdapters.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/engine/JsonTargetAdapters.java): Convert structured `JSON`, `YAML`/`YML`, and `XML` across all supported targets (`JSON`, `YAML`, `XML`, `CSV`, `TSV`, `XLSX`, `ODS`, `GeoJSON`, `ICS`, `VCF`) using hardened namespace-aware DOM XML parsing (repeated elements, `@attr`, `#text`), multi-document large-YAML parsing (64 MB limit), recursive tabular envelope unwrapping, and fail-safe semantic validation via [ConverterErrorMapper.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/queue/ConverterErrorMapper.java).

### Platform Integrations (`platform/`)
- [PlatformOpenController.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenController.java), [PlatformOpenService.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformOpenService.java), [PlatformTokenStore.java](../../../../server/acklet/src/main/java/com/code/acklet/converter/platform/PlatformTokenStore.java): Implements Google OAuth (`drive.file`), sliding 7-day `ACKLET_FC_SESSION`, transparent `refresh_token` grant renewal, SHA-256 verification before upload, and automated upload placement into the user's `Acklet` Google Drive folder.

---

## 3. Shared Icon & Platform Services (Frontend)
- [TS_ICON_MAP](../../../../client/packages/tool-shell/src/components/icon/ts-icon-map.ts) & [TsIconComponent](../../../../client/packages/tool-shell/src/components/icon/ts-icon.component.ts): Support `inlineSvg` (`svgPaths`) so custom SVGs (`srt.svg`, `vtt.svg`) scale seamlessly via `viewBox` and inherit CSS `currentColor`.
- [platform-registry.config.ts](../../../../client/apps/tool-file-converter/src/config/platform-registry.config.ts): Maps Google Docs, Google Sheets, and Google Slides (`docx`/`xlsx`/`pptx` families), keeping single-option formats as direct buttons in Preview and excluding Markdown (`md`/`markdown` preview natively in Acklet).

---

## Related Documents
- [../0-Requirements/api-contract.md](../0-Requirements/api-contract.md) — API endpoints
- [../0-Requirements/format-matrix.md](../0-Requirements/format-matrix.md) — Format capabilities
- [component-tree.md](component-tree.md) — UI structure
