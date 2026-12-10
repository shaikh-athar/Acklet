---
title: "Barcode Generator — Reference Links"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/barcode-generator/README]]"
  - "[[02-features/qr-generator/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[06-templates/tool-structure-guide]]"
depends_on:
  - "[[02-features/barcode-generator/README]]"
tags:
  - feature
  - barcode-generator
  - links
---

# Barcode Generator — Standards & External Links

Part of [[00-index/features-moc]] · Hub: [[02-features/barcode-generator/README]] · Dependencies: [[02-features/barcode-generator/README]] · Design & Routing: [[03-modules/design-system]], [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]

This document lists official technical specifications, RFCs, and related Acklet workspace resources.

---

## 1. Official Standards & Specifications

- [GS1 General Specifications Standard](https://www.gs1.org/standards/barcodes-epcrfid-id-keys/gs1-general-specifications) — Official standard for GTIN-13, GTIN-12, GTIN-8, ITF-14, and GS1 Application Identifiers.
- [GS1 Check Digit Calculation](https://www.gs1.org/services/check-digit-calculator) — Reference Modulo-10 checksum algorithm.
- [ISO/IEC 15417 (Code 128)](https://www.iso.org/standard/43896.html) — Standard for Code 128 symbol specification.
- [ISO/IEC 16388 (Code 39)](https://www.iso.org/standard/43897.html) — Standard for Code 39 symbol specification.
- [ISO/IEC 15420 (EAN/UPC)](https://www.iso.org/standard/46143.html) — Standard for EAN/UPC symbology.
- [International ISBN Agency](https://www.isbn-international.org/) — Specifications for ISBN-13 and ISBN-10 to 13 conversion.
- [W3C Web Barcode Detection API](https://wicg.github.io/shape-detection-api/#barcode-detection-api) — Specification for the native browser `BarcodeDetector` interface.

---

## 2. Related Acklet Workspace Documentation

- [Barcode Technical Specification](../spec.md) — Core Barcode Generator specification.
- [Bulk Specification](../bulk-spec.md) — Batch and label sheet generator specification.
- [Responsive Architecture](../responsive-architecture.md) — Canonical 5-tier responsive layout system.
- [[02-features/qr-generator/README]] — Reference tool for 2D matrix generation and deep-link integration.
- [[06-templates/tool-structure-guide]] — Acklet tool documentation architecture and template guidelines.
- [[03-modules/tool-shell-and-registry]] / [[03-modules/design-system]] — Dual-theme tokens, Spartan UI Helm primitives, and accessibility standards.
