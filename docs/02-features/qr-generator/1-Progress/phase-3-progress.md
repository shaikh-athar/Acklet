---
title: "QR Generator — Phase 3 Progress: Dynamic & Temporary QRs, Frames"
type: feature
status: done
created: 2026-10-21
last_updated: 2026-12-09
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/qr-generator/temporary-qr-codes]]"
  - "[[04-decisions/ADR-006-qr-generator-scope-removal]]"
depends_on:
  - "[[02-features/qr-generator/README]]"
tags:
  - acklet
  - feature
  - qr-generator
  - progress
---

# QR Generator — Phase 3 Progress: Dynamic & Temporary QRs, Frames

Hub: [[02-features/qr-generator/README]] · Catalog: [[00-index/features-moc]] · Scope removal: [[04-decisions/ADR-006-qr-generator-scope-removal]].

## 1. Phase Status
- **Status**: **Complete (All Multi-Stage Deliverables Verified)**
- **Scope**: Spring Boot Dynamic Shortlinks, Temporary (Expiring) QR Codes, Anonymous Manage Keys, Landing Page Viewer, and Decorative Frames. *(Batch QR modal, Brand Tab, and Gradients were removed on Oct 24–25 per [[04-decisions/ADR-006-qr-generator-scope-removal]].)*

---

## 2. Key Deliverables Completed

### Stage A: Static Types & Scannability Verifier
- [x] Implemented all 12 static QR types with pure builders and progressive disclosure.
- [x] Client-side camera scannability verification powered by `jsqr`.
- [x] 30 unit tests covering RFC 5545 line folding, vCard 3.0, Wi-Fi escaping, phone parsing, and crypto BIP21/EIP-681 URIs.

### Stage B: Dynamic QR Backend (Spring Boot 3.4.1)
- [x] Flyway migration `V54__dynamic_qr_codes.sql` creating `qr_codes`, `qr_assets`, and `qr_scans`.
- [x] Base62 shortlink resolution at `/q/{code}` with HTTP 302/307 redirects.
- [x] Anonymous 256-bit manage key authorization with SHA-256 server-side hashing.
- [x] Privacy-preserving scan telemetry (salted daily visitor hash, DNT/GPC compliance).
- [x] Dynamic management drawer (`QrDynamicManagerComponent`) with inline URL editing and analytics charts.

### Stage C: Hosted Dynamic Types & Landing Page Viewer
- [x] Standalone responsive viewer at `/tools/qr-generator/view/:code`.
- [x] Interactive renderers for PDF, Restaurant Menu, Promo Coupon, vCard (`.vcf` download), and Multi-Links.
- [x] Client-side Passcode Gate for PIN-protected hosted content.
- [x] Paused and Expired notice screens.
- [x] Multipart asset upload with local disk storage and SHA-256 deduplication.

### Stage D: Decorative Frames & Temporary (Expiring) QR Codes
- [x] Vector frame styles (`none`, `bottom-banner`, `top-header`, `polaroid`, `badge-pill`, `chat-bubble`, etc.) with customizable CTA captions and color pickers.
- [x] Temporary (Expiring) QR Codes dashboard (`QrTemporaryPanelComponent`) and verification page (`QrVerificationPageComponent`) backed by `/api/v1/qr-links`.
- *(Historical Batch QR modal & CSV/ZIP engine removed from UI scope per [[04-decisions/ADR-006-qr-generator-scope-removal]].)*

### Stage E: Documentation & Comprehensive Testing
- [x] Comprehensive Field Matrix created under `0-Requirements/field-matrix.md`.
- [x] Complete REST API reference created under `3-Reference/api-reference.md`.
- [x] Relational ERD and entity data model created under `3-Reference/data-model.md`.
- [x] Component tree and service architecture updated under `2-Implementation/`.
- [x] 114 frontend Vitest tests and 24 backend JUnit 5 tests passing with zero failures.

---

## 3. Verification Metrics
- **Frontend Test Suite**: 114 / 114 tests passing (`apps/tool-qr-generator`).
- **Backend Test Suite**: 24 / 24 tests passing (`com.code.acklet.tool.tools.qr.*`).
- **Static & Type Checks**: Level A verification passed (`node scripts/verify.mjs -A`).
