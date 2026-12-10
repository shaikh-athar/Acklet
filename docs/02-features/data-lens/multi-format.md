---
title: "DataLens — Multi-Format Workbench Architecture"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/data-lens/README]]"
  - "[[02-features/data-lens/feature]]"
  - "[[02-features/data-lens/UI_REFERENCE]]"
  - "[[02-features/data-lens/LEGEND]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[02-features/data-lens/README]]"
tags:
  - feature
  - data-lens
  - multi-format
---

# DataLens — Multi-Format Structured Data Workbench Architecture

Part of [[00-index/features-moc]] and [[02-features/data-lens/README]]. Integrated with [[03-modules/tool-shell-and-registry]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].

## 1. Architectural Overview & Philosophy

DataLens operates as a **Multi-Format Structured Data Workbench** rather than a single-format JSON tool.

The engine decouples **document formats**, **format capabilities**, and **workbench operations**:

```text
                                DataLens Workbench
                                        │
                                        ▼
                              Structured Data Engine
                                        │
                    ┌───────────────────┼───────────────────┐
                    ▼                   ▼                   ▼
             Format Registry     Document Pipeline   Conversion Matrix
                    │                   │                   │
                    ▼                   ▼                   ▼
              • JSON              • Source Editor     • JSON ↔ YAML
              • YAML              • AST Inspector     • JSON ↔ XML
              • XML               • Local History     • JSON ↔ CSV
              • CSV               • Diff Visualizer   • JSON ↔ TOML
              • TOML              • Graph Canvas      • JSON ↔ cURL
              • cURL              • Code Generator    • Stringify / Unescape
```

---

## 2. Format Capability Matrix

Each format declares its supported capabilities via [FormatRegistryService](../../../client/apps/tool-datalens/src/services/format-registry.service.ts):

| Format | Extensions | Category | Parse | Format | Minify | Sort Keys | Tree | Table | Graph | Stats | Diff | CodeGen |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **JSON** | `.json` | Structured Data | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **YAML** | `.yaml`, `.yml` | Structured Data | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **XML** | `.xml`, `.rss`, `.svg` | Structured Data | ✓ | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | ✓ | — |
| **CSV** | `.csv` | Tabular Data | ✓ | ✓ | — | — | — | ✓ | — | ✓ | ✓ | — |
| **TOML** | `.toml` | Configuration | ✓ | ✓ | — | ✓ | ✓ | — | — | ✓ | ✓ | ✓ |
| **cURL** | `.sh`, Raw | API Script | ✓ | — | — | — | ✓ | ✓ | ✓ | ✓ | — | ✓ |

---

## 3. Bidirectional Conversion & Lossiness Analysis

DataLens provides bidirectional conversion between all registered structured formats:

```text
               ┌──────────┐
      ┌───────▶│   JSON   │◀───────┐
      │        └────┬─────┘        │
      ▼             │              ▼
 ┌─────────┐        │         ┌─────────┐
 │  YAML   │◀───────┼────────▶│   XML   │
 └─────────┘        │         └─────────┘
      ▲             ▼              ▲
      │        ┌─────────┐         │
      └───────▶│   CSV   │◀────────┘
               └─────────┘
```

### 3.1 Lossiness Detection
- **JSON → CSV**: If a JSON document contains nested objects or uneven array schemas, DataLens warns the user of lossy serialization (`Lossy Conversion Notice`) and automatically flattens keypaths (e.g. `user.address.city`).
- **XML ↔ JSON**: Preserves XML attributes by mapping attributes into `@attributes` objects and child text nodes into `#text`.
- **cURL Extraction**: Parses `-d`, `--data`, `--data-raw`, `-H "Content-Type: application/json"` flags to extract clean payload bodies.

---

## 4. Multi-Format Payload Extractors

DataLens automatically extracts JSON/structured payloads from non-standard developer formats:
1. **cURL Commands**: Strips command headers and extracts body payloads.
2. **HTTP Transcripts**: Extracts JSON/XML bodies from raw HTTP request/response headers.
3. **HAR (HTTP Archive) Files**: Extracts request/response postData bodies.
4. **JavaScript `fetch()`**: Ingests code snippets and extracts JSON payloads passed into `JSON.stringify(...)`.

---

## 5. Related Documentation

- Master Overview: [[02-features/data-lens/README]]
- Feature Audit Matrix: [[02-features/data-lens/feature]]
- Canonical UI Reference: [[02-features/data-lens/UI_REFERENCE]]
- Visual Semantics & Action Legend: [[02-features/data-lens/LEGEND]]
- Platform Features Catalog: [[00-index/features-moc]]
