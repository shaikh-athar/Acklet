---
title: "ADR-004: Java Image & Document Conversion Library Evaluation"
type: decision
status: done
created: 2026-11-13
last_updated: 2026-12-09
owner: "Acklet Platform Architecture"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[02-features/image-converter/README]]"
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/backend-file-converter-workers]]"
depends_on:
  - "[[04-decisions/README]]"
tags:
  - acklet
  - decision
  - adr
  - java
  - converter
---

# ADR-004: Java Image & Document Conversion Library Evaluation

## 1. Basic Information
- **Decision Status:** Accepted (recorded in [[04-decisions/README]] and indexed under [[00-index/decisions-moc]]).
- **Context & Summary:** Evaluated server-side Java image and document libraries (TwelveMonkeys ImageIO, Apache PDFBox, Apache Commons Imaging, Apache Batik) against Acklet's client-side Pure-TS engine and cloud File Converter worker requirements.
- **Scope:** `tools` (`image-converter` stays `executionMode: 'browser'`) and `server` (`file-converter` cloud workers in `server/acklet/pom.xml` and `backend/file-converter/`).

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — Hybrid Split: Client Pure-TS for Image Converter + Permissive Java Stack for Cloud File Converter):* Keep **Image Converter** 100% browser-side ([[02-features/image-converter/README]]) using native browser codecs + 23 Pure-TS codecs ([[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]). For **File Converter** cloud document/image jobs ([[02-features/file-converter/README]], [[03-modules/backend-file-converter-workers]]), standardize on permissive Java libraries in `server/acklet/pom.xml`: **TwelveMonkeys ImageIO** (`3.11.0`, BSD-3-Clause for TIFF/BMP/WebP), **Apache PDFBox** (`3.0.3`, Apache-2.0), **Apache POI** (`5.3.0`, Apache-2.0), **JODConverter** (`4.4.9`), and **Apache Batik** (`1.17`, Apache-2.0, strictly sandboxed against XXE/scripts).
  2. *Option B (Rejected — Route All Image Conversions Through Java Backend):* Rejected because server round-trips add latency, R2 bandwidth cost, and privacy surface for conversions the browser already handles instantaneously.
  3. *Option C (Rejected — Apache Commons Imaging as Primary Encoder):* Rejected for primary encoding due to slower throughput and lack of modern web formats (AVIF/WebP/JXL).
- **Consequences & Trade-offs:**
  - Image Converter incurs zero server compute cost and zero network upload for user images.
  - Cloud File Converter gains broad Office/PDF/TIFF/SVG conversion coverage under BSD/Apache-2.0 licensing, while requiring strict Batik XML/script sandboxing.
- **Code & Config Affected:**
  - [server/acklet/pom.xml](../../server/acklet/pom.xml) (`pdfbox`, `poi`, `jodconverter-local`, `twelvemonkeys`, `batik-transcoder`)
  - [backend/file-converter/generators/](../../backend/file-converter/generators/)
  - [client/apps/tool-file-converter/](../../client/apps/tool-file-converter/)

## 3. Goals
- Keep casual image conversions 100% private and instant in-browser while maintaining a commercially safe, reliable Java stack for cloud document/Office pipelines.

## 4. What We Have Done
- `2026-11-13` — Completed comparative evaluation matrix across TwelveMonkeys, PDFBox, Commons Imaging, and Batik.
- `2026-12-09` — Converted `java-conversion-evaluation.md` into `ADR-004` following Master Template and linked [[00-index/decisions-moc]].

## 5. What Remains
- Periodically benchmark PDFBox 3.x memory caps on >200-page PDF rasterization jobs in `PdfConversionWorker`.

## 6. What We Need To Do
- Keep Apache Batik XML external entity (XXE) and script execution disabled across all SVG rasterization code paths.

## 7. What Can We Enhance
- Evaluate headless native AVIF/HEIC workers only if enterprise cloud File Converter batch demand justifies dedicated worker containers.

## 8. Future Plans
- Re-evaluate Java vs Rust/WASM sidecar codecs if cloud batch volume for camera RAW or multi-gigabyte TIFFs scales significantly.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-11-13 | Initial Java conversion library evaluation authored | Document backend image library trade-offs | `docs/04-decisions/ADR-004-java-conversion-library-evaluation.md` | Restore prior markdown note |
| 2026-12-09 | Converted to Master Template `ADR-004` | Phase 2/3 docs vault restructuring | `docs/04-decisions/ADR-004-java-conversion-library-evaluation.md` | Revert via git history |
