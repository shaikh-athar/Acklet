---
title: "File Converter — Format Support & Capability Matrix"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/0-Requirements/features]]"
  - "[[02-features/file-converter/0-Requirements/requirements]]"
  - "[[02-features/file-converter/2-Implementation/service-design]]"
  - "[[03-modules/backend-file-converter-workers]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[04-decisions/ADR-004-java-conversion-library-evaluation]]"
tags:
  - feature
  - file-converter
  - format-matrix
---

# File Converter — Format Support & Capability Matrix

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[04-decisions/ADR-004-java-conversion-library-evaluation]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## 1. Registry Summary (222 Total Pairs)

All supported conversions are governed by [conversions.json](../../../../server/acklet/src/main/resources/conversions.json) and synchronized with [backend/file-converter/registry/conversions.json](../../../../backend/file-converter/registry/conversions.json):

| Tier | Count | UI Visibility | Engine / Notes |
|---|---|---|---|
| **Stable (`tested`)** | 198 | Shown in dropdowns | Verified JODConverter, Pure-Java `StructuredDocument`, PDFBox, POI, ImageIO/Batik, Jackson, and subtitle/contact adapters. |
| **Layout-Reflow Notice (`tested`)** | 14 | Shown + inline `?` notice (`This format may not keep the exact layout.`) | Complex reflow conversions such as `PDF → DOCX`, `PDF → XLSX`, `PDF → ODT`, `PDF → RTF`, `scanned → OCR`. |
| **Not Offered (`not_offered`)** | 10 | Blocked from target dropdowns | Includes **`.doc` output targets** (removed in favor of `.docx`), `PDF → PPTX`, and unverified pairs. |

---

## 2. Core Office, Spreadsheet, Presentation, Image & PDF Pairs

| Input Format | Verified Output Formats | Primary Runtime / Engine | Recommendation / Notes |
|---|---|---|---|
| `DOCX` | `PDF`, `ODT`, `RTF`, `HTML`, `MD`, `TXT` | Server (`office-to-pdf`, `BinaryDocReader`/`WordDocumentReader` + `StructuredDocumentRenderer`) | Preserves headings, font families, colors, highlights, lists, tables, charts (`OoxmlChartRasterizer`), EMF/WMF/PNG/JPEG media. |
| `DOC` (input only) | `PDF`, `DOCX`, `ODT`, `RTF`, `HTML`, `MD`, `TXT` | Server (`BinaryDocReader` OLE2 + `textutil` fallback) | Reads binary Word 97–2003 streams (`STSH`, `PlfLst`, `PlcfSpa`, Escher `FBSE`). `.doc` as an **output target** is removed. |
| `ODT` | `DOCX`, `PDF`, `RTF`, `HTML`, `MD`, `TXT` | Server (`OdtConversionAdapter`) | Inherits `default-style` & `parent-style-name`, lists, shaded tables, `Object */content.xml` charts (`OoxmlChartRasterizer.rasterizeOdfChartXmlToPng`), and `Pictures/*` / `media/*` assets. |
| `RTF` | `DOCX`, `PDF`, `ODT`, `HTML`, `MD`, `TXT` | Server (`RtfConversionAdapter`) | Parses `\fonttbl`, `\colortbl`, codepages, `\uN?`, bordered `\cellx` tables, `\info`, hyperlinks, and `\pict` PNG/JPEG payloads. |
| `TXT` | `PDF`, `DOCX`, `ODT`, `RTF`, `HTML`, `MD`, `SRT`, `VTT` | Server (`TxtConversionAdapter`) | Auto-detects BOM/`UTF-8`/`UTF-16`/Windows-1252; builds timed cues from explicit timestamps or automatic prose segmentation for `SRT`/`VTT`. |
| `MD` | `PDF`, `DOCX`, `ODT`, `RTF`, `HTML`, `TXT` | Server (`MarkdownConversionAdapter`) | Supports ATX/Setext headings, fenced code blocks, GFM aligned tables, blockquotes, nested lists, inline formatting, and data-URI images. |
| `HTML` | `PDF`, `DOCX`, `ODT`, `RTF`, `MD`, `TXT` | Server (`HtmlConversionAdapter`) | Tolerant parsing with sanitized script/iframe/SSRF stripping, CSS font/color/background rules, tables, and base64 images. |
| `EPUB` | `PDF`, `DOCX`, `ODT`, `RTF`, `HTML`, `MD`, `TXT` | Server (`EpubConversionAdapter`) | EPUB 2 & 3 OPF spine ordering, metadata, tables, lists, and chapter images (rejects DRM cleanly). |
| `XLSX` / `XLS` / `ODS` | `PDF`, `CSV`, `TSV`, `XLSX`, `ODS` | Server / Browser (`office-data`, `office-to-pdf`) | Preserves tabular sheets; enforces >= 1 table data row on spreadsheet output (`NO_TABLE_FOUND` otherwise). |
| `PPTX` / `ODP` | `PDF`, `PNG`, `JPG`, `TXT`, `ODT` | Server (`office-to-pdf`, `PdfBoxEngine`) | Pure-Java slide rasterization (`PNG`/`JPG`, ZIP-packaged for multi-slide decks) works even when LibreOffice is offline. |
| `PDF` | `PNG`, `JPG`, `TXT`, `DOCX`, `XLSX`, `ODT`, `RTF` | Server / Browser (`pdf-to-image`, `pdf-to-text`, reflow) | Configurable DPI (`150`, `200`, `300`) and page range for image output; text retention & OCR guards. |
| `PNG` / `JPG` / `WebP` / `BMP` / `SVG` / `AVIF` | Inter-image, `PDF` | Browser / Server | Animated multi-frame support (`GIF`/`WebP`), SVG vector rasterization via Batik, alpha transparency guards. |
| `SRT` ↔ `VTT` | `VTT`, `SRT` | Browser (`SubtitleConversionAdapter`) | Millisecond-accurate cue conversion preserving formatting tags and cue sequence. |
| `VCF` ↔ `CSV` | `CSV`, `VCF` | Browser (`ContactConversionAdapter`) | RFC 6350 vCard ↔ RFC 4180 CSV field mapping. |
| `JSON` | `CSV`, `TSV`, `XLSX`, `ODS`, `YAML`, `XML`, `GeoJSON`, `ICS`, `VCF` | Server (`JacksonEngine` + `JsonTargetAdapters`) | Structured flattening, typed XLSX/ODS sheets, RFC 7946 GeoJSON, RFC 5545 iCalendar, vCard 3.0. |

---

## 3. Magic Bytes & Validation Rules

| Format | Magic Signature / Structural Check | Notes |
|---|---|---|
| **PDF** | `%PDF-` (`25 50 44 46`) | Checked for corruption and encryption markers (`ENCRYPTED_FILE`). |
| **DOCX / ODT / XLSX / PPTX / EPUB** | `50 4B 03 04` (`PK..`) | Hardened via `SafeArchiveSupport` (max 2,500 entries, 25 MB/entry, 120 MB uncompressed, 120:1 ratio, Zip Slip blocked). |
| **DOC (legacy input)** | `D0 CF 11 E0 A1 B1 1A E1` (OLE2 Compound File) | Parsed cleanly via `BinaryDocReader` (`WordDocument` / `1Table` / `0Table` / `Data`). |
| **RTF** | `{\rtf` | Validated via iterative O(N) brace-depth scanner in `ConverterValidator`. |
| **PNG / JPG / WebP** | `89 50 4E 47`, `FF D8 FF`, `RIFF...WEBP` | Image outputs verified non-zero dimensions via `ImageIO`. |
| **SRT / VTT** | Cue index + `-->` / `WEBVTT` header | `TXT → SRT/VTT` accepts both timestamped cues and prose lines (empty text fails cleanly with `NO_SUBTITLE_TIMESTAMPS`). |

---

## Related Documents
- [features.md](features.md) — Feature specifications
- [requirements.md](requirements.md) — Requirements & limits
- [../2-Implementation/service-design.md](../2-Implementation/service-design.md) — Adapter & validator implementation
