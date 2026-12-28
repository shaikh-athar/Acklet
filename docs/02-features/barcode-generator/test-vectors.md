---
title: "Barcode Generator — Test Vectors & Symbology Compatibility Matrix"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/barcode-generator/README]]"
  - "[[02-features/barcode-generator/spec]]"
  - "[[02-features/barcode-generator/bulk-spec]]"
  - "[[02-features/barcode-generator/responsive-architecture]]"
  - "[[02-features/barcode-generator/format-registry]]"
  - "[[02-features/barcode-generator/security]]"
  - "[[02-features/barcode-generator/0-Requirements/library-selection]]"
  - "[[02-features/barcode-generator/changelog]]"
  - "[[08-archive/tools/barcode-generator/format-matrix]]"
depends_on:
  - "[[02-features/barcode-generator/README]]"
  - "[[02-features/barcode-generator/format-registry]]"
tags:
  - feature
  - barcode-generator
  - test-vectors
  - format-matrix
---

# Barcode Generator — Test Vectors & Symbology Compatibility Matrix

Part of [[00-index/features-moc]] and [[02-features/barcode-generator/README]]. Cross-checked against [[02-features/barcode-generator/format-registry]] and consolidating [[08-archive/tools/barcode-generator/format-matrix]]. All vectors are continuously verified via automated Vitest test suites ([`validator.service.spec.ts`](../../../client/apps/tool-barcode-generator/src/services/validator.service.spec.ts), [`check-digit.service.spec.ts`](../../../client/apps/tool-barcode-generator/src/services/check-digit.service.spec.ts), [`bulk-generator.service.spec.ts`](../../../client/apps/tool-barcode-generator/src/services/bulk-generator.service.spec.ts), [`barcode-engine.adapter.spec.ts`](../../../client/apps/tool-barcode-generator/src/services/barcode-engine.adapter.spec.ts), [`responsive-layout.spec.ts`](../../../client/apps/tool-barcode-generator/src/config/responsive-layout.spec.ts), [`format-matrix.spec.ts`](../../../client/apps/tool-barcode-generator/src/config/format-matrix.spec.ts)).

---

## 1. Checksum & Conversion Vectors

### 1.1 EAN-13 (GTIN-13)
- **12-digit payload**: `400638133393`
- **Computed check digit**: `1`
- **Full valid code**: `4006381333931`
- **Human-readable grouping**: `4 006381 333931`
- **Result**: PASS

### 1.2 UPC-A (GTIN-12)
- **11-digit payload**: `03600029145`
- **Computed check digit**: `2`
- **Full valid code**: `036000291452`
- **Human-readable grouping**: `0 36000 29145 2`
- **Result**: PASS

### 1.3 EAN-8
- **7-digit payload**: `9638507`
- **Computed check digit**: `4`
- **Full valid code**: `96385074`
- **Human-readable grouping**: `9638 5074`
- **Result**: PASS

### 1.4 ISBN-13
- **12-digit payload**: `978030640615`
- **Computed check digit**: `7`
- **Full valid code**: `9780306406157`
- **Human-readable grouping**: `978-0-306-40615-7`
- **Result**: PASS

### 1.5 ISBN-10 to ISBN-13 Conversion
- **Raw input**: `0-306-40615-2`
- **Prefix prepended**: `978`
- **Computed check digit**: `7`
- **Converted output**: `9780306406157`
- **Result**: PASS

### 1.6 ITF-14
- **13-digit payload**: `1001234567890`
- **Computed check digit**: `2`
- **Full valid code**: `10012345678902`
- **Result**: PASS

---

## 2. Rejection & Error Recovery Vectors

| Test Case | Format | Input | Expected Output & Message | Suggested Action | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Letters in numeric format | `ean13` | `400638133393A` | Invalid: *"Use digits only."* | None | PASS |
| Letters in numeric format | `upca` | `03600029145A` | Invalid: *"Use digits only."* | None | PASS |
| Length below minimum | `ean8` | `12345` | Invalid: *"Enter 7 or 8 digits."* | None | PASS |
| Incorrect check digit | `ean13` | `4006381333939` | Invalid: *"Check digit should be 1."* | None | PASS |
| Odd length Interleaved 2 of 5 | `itf` | `12345` | Invalid: *"Length must be an even number of digits."* | `prepend-zero` ("Add a leading 0") | PASS |
| Lowercase in Code 39 | `code39` | `acklet-123` | Invalid: *"Use uppercase letters, digits and - . $ / + %."* | `uppercase` ("Convert to uppercase") | PASS |
| GS1 DataBar Limited leading digit | `gs1-databar` | `20012345678909` | Invalid: *"Limited accepts only GTINs starting with 0 or 1."* | None | PASS |
| URL in 1D barcode | `code128` | `https://example.com/checkout` | Suggestion chip: QR Generator recommendation | None | PASS |

---

## 3. Bulk & Formula Injection Vectors

| Vector Payload | Input Mode | Expected Processed Cell | Defended Against |
| :--- | :--- | :--- | :--- |
| `=SUM(A1:A10)` | CSV Upload / Paste | `'=SUM(A1:A10)` | Spreadsheet formula execution |
| `-10+20` | CSV Upload / Paste | `'-10+20` | Dynamic cell evaluation |
| `+18005550199` | CSV Upload / Paste | `'+18005550199` | Formula hijacking |
| `@cmd` | CSV Upload / Paste | `'@cmd` | DDE / command injection |
| `12345\tEVIL` | CSV Upload / Paste | `'12345\tEVIL` | Tab-delimited command piping |

---

## 4. Fuzz & Robustness Vectors

- **High-volume character payload**: Inputs exceeding 5,000 characters (e.g. `A.repeat(5000)`) are cleanly rejected by the bounds checker before entering the encoding adapter.
- **Null and control bytes**: Inputs containing `\x00`, `\x08`, and Unicode surrogates are sanitized without throwing unhandled exceptions or freezing the browser thread.
- **Dual Decoder Verification**: Test SVGs are verified against the browser's native `BarcodeDetector` when available, with fallback to `@zxing/library` to confirm round-trip decodability.

---

## 5. Symbology Compatibility Matrix (68 Verified Cases)

Merged from [[08-archive/tools/barcode-generator/format-matrix]]:

| Format | Variant | Input | Status | Details |
| :--- | :--- | :--- | :--- | :--- |
| Code 128 | Standard | `A` | PASS | Rendered valid SVG with positive dimensions |
| Code 128 | Standard | `TEST12345` | PASS | Rendered valid SVG with positive dimensions |
| Code 128 | Standard | `LONG-STRING-VARIABLE-TEST-1234567890` | PASS | Rendered valid SVG with positive dimensions |
| EAN-13 | Standard | `400638133393` | PASS | Rendered valid SVG with positive dimensions |
| EAN-13 | Standard | `4006381333931` | PASS | Rendered valid SVG with positive dimensions |
| EAN-13 | Standard | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| EAN-8 | Standard | `9638507` | PASS | Rendered valid SVG with positive dimensions |
| EAN-8 | Standard | `96385074` | PASS | Rendered valid SVG with positive dimensions |
| EAN-8 | Standard | `90909092` | PASS | Rendered valid SVG with positive dimensions |
| UPC-A | Standard | `03600029145` | PASS | Rendered valid SVG with positive dimensions |
| UPC-A | Standard | `036000291452` | PASS | Rendered valid SVG with positive dimensions |
| UPC-A | Standard | `012345678905` | PASS | Rendered valid SVG with positive dimensions |
| UPC-E | Standard | `0123456` | PASS | Rendered valid SVG with positive dimensions |
| UPC-E | Standard | `01234565` | PASS | Rendered valid SVG with positive dimensions |
| UPC-E | Standard | `123456` | PASS | Rendered valid SVG with positive dimensions |
| ISBN | Standard | `0306406152` | PASS | Rendered valid SVG with positive dimensions |
| ISBN | Standard | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| ISBN | Standard | `9790260000438` | PASS | Rendered valid SVG with positive dimensions |
| Code 39 | Standard | `A` | PASS | Rendered valid SVG with positive dimensions |
| Code 39 | Standard | `ACKLET-1` | PASS | Rendered valid SVG with positive dimensions |
| Code 39 | Standard | `CODE39-TEST-1234567890` | PASS | Rendered valid SVG with positive dimensions |
| Code 93 | Standard | `A` | PASS | Rendered valid SVG with positive dimensions |
| Code 93 | Standard | `ACKLET-93` | PASS | Rendered valid SVG with positive dimensions |
| Code 93 | Standard | `CODE93-FULL-TEST-12345` | PASS | Rendered valid SVG with positive dimensions |
| ITF-14 | Standard | `1001234567890` | PASS | Rendered valid SVG with positive dimensions |
| ITF-14 | Standard | `10012345678902` | PASS | Rendered valid SVG with positive dimensions |
| ITF-14 | Standard | `00012345678905` | PASS | Rendered valid SVG with positive dimensions |
| Interleaved 2 of 5 | Standard | `12` | PASS | Rendered valid SVG with positive dimensions |
| Interleaved 2 of 5 | Standard | `24681357` | PASS | Rendered valid SVG with positive dimensions |
| Interleaved 2 of 5 | Standard | `123456789012` | PASS | Rendered valid SVG with positive dimensions |
| Codabar | Standard | `A12B` | PASS | Rendered valid SVG with positive dimensions |
| Codabar | Standard | `A12345B` | PASS | Rendered valid SVG with positive dimensions |
| Codabar | Standard | `B1234567890D` | PASS | Rendered valid SVG with positive dimensions |
| Data Matrix | Standard | `A` | PASS | Rendered valid SVG with positive dimensions |
| Data Matrix | Standard | `TEST-DATA-MATRIX` | PASS | Rendered valid SVG with positive dimensions |
| Data Matrix | Standard | `https://acklet.com/tool/barcode` | PASS | Rendered valid SVG with positive dimensions |
| PDF417 | Standard | `A` | PASS | Rendered valid SVG with positive dimensions |
| PDF417 | Standard | `PASSENGER:DOE/JOHN TICKET:982341` | PASS | Rendered valid SVG with positive dimensions |
| PDF417 | Standard | `PDF417-EXTENSIVE-PAYLOAD-TEST` | PASS | Rendered valid SVG with positive dimensions |
| Aztec | Standard | `A` | PASS | Rendered valid SVG with positive dimensions |
| Aztec | Standard | `AZTEC-DATA` | PASS | Rendered valid SVG with positive dimensions |
| Aztec | Standard | `AZTEC-HIGH-DENSITY-TEST` | PASS | Rendered valid SVG with positive dimensions |
| ISSN | Standard | `12345679` | PASS | Rendered valid SVG with positive dimensions |
| ISSN | Standard | `9771234567003` | PASS | Rendered valid SVG with positive dimensions |
| ISSN | Standard | `9772049363002` | PASS | Rendered valid SVG with positive dimensions |
| ISMN | Standard | `979026000043` | PASS | Rendered valid SVG with positive dimensions |
| ISMN | Standard | `9790260000438` | PASS | Rendered valid SVG with positive dimensions |
| ISMN | Standard | `9790001150019` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Omnidirectional | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Omnidirectional | `09780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Truncated | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Truncated | `09780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Stacked | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Stacked | `09780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Stacked Omnidirectional | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Stacked Omnidirectional | `09780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Limited | `09780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Limited | `19780306406154` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Expanded | `(01)09521234543213(3103)000123` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Expanded | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Expanded Stacked | `(01)09521234543213(3103)000123` | PASS | Rendered valid SVG with positive dimensions |
| GS1 DataBar | Expanded Stacked | `9780306406157` | PASS | Rendered valid SVG with positive dimensions |
| Code 39 Extended | Standard | `Code39_Full_Ascii!` | PASS | Rendered valid SVG with positive dimensions |
| MSI Plessey | Standard | `8492015` | PASS | Rendered valid SVG with positive dimensions |
| Code 11 | Standard | `8401-92` | PASS | Rendered valid SVG with positive dimensions |
| Standard 2 of 5 | Standard | `91827364` | PASS | Rendered valid SVG with positive dimensions |
| Telepen | Standard | `TLP-9482` | PASS | Rendered valid SVG with positive dimensions |

---

## 6. Related Documentation
- Technical Specification: [[02-features/barcode-generator/spec]]
- Bulk Specification: [[02-features/barcode-generator/bulk-spec]]
- Responsive Architecture: [[02-features/barcode-generator/responsive-architecture]]
- Format Registry: [[02-features/barcode-generator/format-registry]]
- Security Baseline: [[02-features/barcode-generator/security]]
- Library Selection & Licenses: [[02-features/barcode-generator/0-Requirements/library-selection]]
- Changelog: [[02-features/barcode-generator/changelog]]
