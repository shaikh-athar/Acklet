---
title: "Barcode Generator — Library Selection & Third-Party Licenses"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/barcode-generator/README]]"
  - "[[02-features/barcode-generator/spec]]"
  - "[[02-features/barcode-generator/security]]"
  - "[[02-features/barcode-generator/test-vectors]]"
  - "[[02-features/barcode-generator/changelog]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
  - "[[08-archive/tools/barcode-generator/library-licenses]]"
depends_on:
  - "[[02-features/barcode-generator/README]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
tags:
  - feature
  - barcode-generator
  - dependencies
  - licensing
---

# Barcode Generator — Library Selection, Dependencies & Licenses

Part of [[00-index/features-moc]] and [[02-features/barcode-generator/README]]. Permissive commercial licensing aligns with [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] and [[07-operations/third-party-notices-and-licenses]], consolidating [[08-archive/tools/barcode-generator/library-licenses]].

---

## 1. Engine Options Evaluated (Phase 1 Core 1D vs. Phase 2+ 2D/Bulk)

| Option | Method | Pros | Cons | Decision |
| :--- | :--- | :--- | :--- | :--- |
| **Pure Custom Vector Adapter (Core 1D)** | Generates SVG `<path d="M..."/>` directly from binary module tables | Zero npm dependencies, 100% offline, < 15 KB footprint, infinite vector scalability, full control of quiet zones & ITF-14 bearer bars | Requires manual module tables for 11 core 1D formats | **SELECTED (Core 1D)** |
| **`bwip-js` (Extended & 2D)** | Multi-symbology barcode engine (lazy-loaded) | Covers 100+ formats including Data Matrix, PDF417, Aztec, GS1 DataBar | Larger chunk size; overkill for initial 1D-only MVP | **SELECTED (Phase 2+ lazy-loaded for 2D/extended)** |
| **JsBarcode** | Standard 1D generator | Easy 1D setup | Extra dependency, lacks ITF-14 bearer bar options and UPC-E zero-suppression | **Rejected** |

---

## 2. Selection Rationale for Core 1D SVG Engine
1. **Minimal Footprint & YAGNI:** Core 1D module encoding across 11 formats runs in `< 2 ms` with zero WebAssembly startup delay.
2. **Infinite Resolution:** Pure `<path d="M..."/>` vector output guarantees crisp printing at any DPI without raster blur.
3. **Adapter Decoupling (`BarcodeEngineAdapter`):** Extended 2D symbologies (`Data Matrix`, `PDF417`, `Aztec`, `GS1 DataBar`) lazy-load `bwip-js` behind the adapter interface without altering UI components.

---

## 3. Pinned Production Dependencies & Licenses (Phase 2+)

Merged from [[08-archive/tools/barcode-generator/library-licenses]]:

| Package | Version | License | Primary Purpose | Integration & Bundle Strategy |
| :--- | :--- | :--- | :--- | :--- |
| `bwip-js` | `^4.11.4` | MIT | Extended 1D and 2D vector barcode generation engine | Lazy-loaded on demand; pure vector SVG output; no server execution |
| `@zxing/library` | `^0.23.0` | Apache-2.0 | Multi-format barcode decoder and reader | Lazy-loaded fallback verifier when native `BarcodeDetector` is absent |
| `jszip` | `^3.10.1` | MIT | Client-side archive compression | Lazy-loaded during Bulk batch export to build `.zip` archives of PNG/SVG barcodes |
| `rxjs` | `~7.8.0` | Apache-2.0 | Reactive event handling and debouncing | Core framework dependency; 150 ms debounce for live input |
| `tslib` | `^2.3.0` | 0BSD | TypeScript runtime helper functions | Core compilation helper |

---

## 4. Silent Verification Strategy
1. **Primary Verifier:** Browser-native `BarcodeDetector` API (hardware-accelerated decode checks against rendered canvas bitmaps).
2. **Fallback Decoder:** `@zxing/library` (lazy-loaded) plus dedicated vector stroke parser for Standard 2 of 5 when `BarcodeDetector` is unavailable (e.g., Firefox/Safari).
3. **Non-Intrusive UX:** Passing checks show no noisy popups; failures surface a quiet warning pill below preview or `"X of N verified"` badge in Bulk mode.

---

## 5. Dependency Hygiene & License Summaries
- **Vulnerability & Bundle Hygiene:** Periodic `npm audit`; zero third-party CDN calls (`script-src 'self'`); all libraries bundled locally into the app artifact.
- **MIT (`bwip-js`, `jszip`):** Permissive commercial license permitting modification, distribution, and commercial use with copyright/permission notice retention.
- **Apache-2.0 (`@zxing/library`, `rxjs`):** Permissive commercial license with patent grant and `NOTICE`/license retention (see [[07-operations/third-party-notices-and-licenses]]).

---

## 6. Related Documentation
- Hub: [[02-features/barcode-generator/README]]
- Technical Specification: [[02-features/barcode-generator/spec]]
- Security Baseline: [[02-features/barcode-generator/security]]
- Test Vectors & Format Matrix: [[02-features/barcode-generator/test-vectors]]
- Tool Shell & Registry: [[03-modules/tool-shell-and-registry]]
