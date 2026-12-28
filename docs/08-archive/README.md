---
title: "Acklet Documentation Archive Index"
type: operations # feature | module | decision | overview | operations | changelog
status: done # planned | in-progress | done | deprecated
created: 2026-12-09
last_updated: 2026-12-09
owner: "vault-architect"
related:
  - "[[00-index/README]]"
  - "[[08-archive/migration-log]]"
  - "[[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]"
depends_on:
  - "[[08-archive/migration-log]]"
tags:
  - acklet
  - archive
  - provenance
---

# Acklet Documentation Archive Index

## 1. Basic Information
- **Summary:** Read-only archive of retired tools (`airvault/`), superseded architecture/strategy docs, completed milestone dumps, and merged source originals.
- **Purpose:** Enforce Acklet's **never hard-delete documentation** policy while keeping active vault folders (`00-index/`..`07-operations/`) clean and authoritative.
- **Scope:** Full index of every folder and file in `08-archive/`, anchored by [[08-archive/migration-log]] and linked from [[00-index/README]].

## 2. Advanced Information
### 2.1 Migration Provenance
- [[08-archive/migration-log]] — Complete 250-path mapping (`old_path -> phase1_class -> phase2_action -> new_path_or_target`).

### 2.2 Operations Archive (`08-archive/operations/`)
- [[08-archive/operations/licenses]] — Original Image Compressor GPLv3/GPLv2 encoder audit (merged into [[07-operations/third-party-notices-and-licenses]] & [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]).

### 2.3 Platform & Strategy Archive (`08-archive/platform/`)
- [[08-archive/platform/Acklet Design System Strategy]]
- [[08-archive/platform/Acklet Feature Catalog]]
- [[08-archive/platform/Acklet Growth Strategy]]
- [[08-archive/platform/Acklet Information Architecture]]
- [[08-archive/platform/Acklet MVP Strategy]]
- [[08-archive/platform/Acklet Product Requirements]]
- [[08-archive/platform/Acklet Product Roadmap]]
- [[08-archive/platform/Acklet Product Vision]]
- [[08-archive/platform/Acklet User Experience]]
- [[08-archive/platform/Acklet User Philosophy]]
- [[08-archive/platform/Design-System]]
- [[08-archive/platform/Product-Experience-System]]
- [[08-archive/platform/UI-FOUNDATION]]
- [[08-archive/platform/defination]]
- [[08-archive/platform/legacy-tools-readme]]
- [[08-archive/platform/standalone-tool-architecture]]
- [[08-archive/platform/tool-ui-harmonization-audit]]

### 2.4 Retired Tool: AirVault (`08-archive/tools/airvault/`)
Retired per [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]] (`/tools/app/airvault` redirects to `/tools/clipboard`):
- [[08-archive/tools/airvault/README]]
- [[08-archive/tools/airvault/LEGEND]]
- [[08-archive/tools/airvault/UI_REFERENCE]]
- [[08-archive/tools/airvault/description]]
- [[08-archive/tools/airvault/feature]]
- [[08-archive/tools/airvault/feature-1-auth]]
- [[08-archive/tools/airvault/feature-2-3-device-management]]
- [[08-archive/tools/airvault/feature-4-clipboard-capture]]
- [[08-archive/tools/airvault/feature-5-clipboard-synchronization]]
- [[08-archive/tools/airvault/feature-6-current-clipboard]]
- [[08-archive/tools/airvault/feature-7-history-memory]]
- [[08-archive/tools/airvault/feature-8-security-privacy]]
- [[08-archive/tools/airvault/feature-9-settings-preferences]]
- [[08-archive/tools/airvault/feature-10-diagnostics-telemetry]]
- [[08-archive/tools/airvault/feature-11-export-import]]
- [[08-archive/tools/airvault/feature-12-backend-architecture]]
- [[08-archive/tools/airvault/feature-13-web-workers-pipeline]]
- [[08-archive/tools/airvault/motion]]
- [[08-archive/tools/airvault/scaling-100k-websockets]]

### 2.5 Tool Archives (`08-archive/tools/*`)
- **Barcode Generator (`08-archive/tools/barcode-generator/`):**
  - [[08-archive/tools/barcode-generator/format-matrix]]
  - [[08-archive/tools/barcode-generator/library-licenses]]
  - [[08-archive/tools/barcode-generator/phase-1-progress]]
- **DataLens (`08-archive/tools/data-lens/`):**
  - [[08-archive/tools/data-lens/description]]
- **File Converter (`08-archive/tools/file-converter/`):**
  - [[08-archive/tools/file-converter/file-converter-inventory]]
  - [[08-archive/tools/file-converter/root-file-converter]]
- **Image Compressor (`08-archive/tools/image-compressor/`):**
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_FLOW_PRIORITIES_TRANSFORMS_AND_TIFF]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_PHASE1_CODEC_INTEGRATION]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_PHASE2_FORMAT_OPTIMIZATION]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_PHASE3_CORRECTIONS_QUALITY_OPTIMIZATION]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_PHASE3_INTELLIGENT_OPTIMIZATION]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_PHASE3_UI_NAVIGATION_UNRESTRICTED_OPTIMIZATION]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_PHASE4_ACHIEVABLE_SIZE_INTELLIGENCE]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_RESPONSIVE_OVERHAUL]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_TECHNICAL_AUDIT]]
  - [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_WORKSPACE_ACTIONS_AND_REPEATED_CUSTOMIZATION]]
  - [[08-archive/tools/image-compressor/compression-bench-v2]]
  - [[08-archive/tools/image-compressor/root-image-compressor-architecture]]
  - [[08-archive/tools/image-compressor/root-image-compressor]]
- **Online Clipboard (`08-archive/tools/online-clipboard/`):**
  - [[08-archive/tools/online-clipboard/root-online-clipboard]]
- **QR Generator (`08-archive/tools/qr-generator/`):**
  - [[08-archive/tools/qr-generator/0-Requirements-api-contract]]
  - [[08-archive/tools/qr-generator/0-Requirements-library-selection]]
  - [[08-archive/tools/qr-generator/3-Reference-glossary]]
  - [[08-archive/tools/qr-generator/3-Reference-learnings]]
  - [[08-archive/tools/qr-generator/3-Reference-links]]
  - [[08-archive/tools/qr-generator/implementation-log]]
  - [[08-archive/tools/qr-generator/issues-and-fixes]]
  - [[08-archive/tools/qr-generator/phase-1-progress]]
  - [[08-archive/tools/qr-generator/phase-2-progress]]

## 3. Goals
- Preserve 100% of historical documentation provenance with zero hard-deleted `.md` files and zero unindexed archive files.

## 4. What We Have Done
- `2026-12-09` — Indexed all 67 archived files and [[08-archive/migration-log]] under `08-archive/README.md`.

## 5. What Remains
- Keep archived files read-only; treat active docs under `01-overview/`–`07-operations/` as the sole source of truth.

## 6. What We Need To Do
- Route any future retired tool specs or superseded logs here and append a link in Section 2.

## 7. What Can We Enhance
- Add archival banner notices only if someone mistakenly links an archived file as current.

## 8. Future Plans
- Retain historical archives indefinitely for audit traceability.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created archive index linking all 67 archived documents | Phase 2 vault restructuring | `08-archive/README.md` | Remove file if reverting vault structure |
