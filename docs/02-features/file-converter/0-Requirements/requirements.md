---
title: "File Converter — Requirements & Specifications"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/file-converter/README]]"
  - "[[02-features/file-converter/0-Requirements/features]]"
  - "[[02-features/file-converter/0-Requirements/format-matrix]]"
  - "[[02-features/file-converter/0-Requirements/api-contract]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[07-operations/google-workspace-integration]]"
depends_on:
  - "[[02-features/file-converter/README]]"
  - "[[03-modules/design-system]]"
tags:
  - feature
  - file-converter
  - requirements
---

# File Converter — Requirements & Specifications

Part of [[00-index/features-moc]] · Hub: [[02-features/file-converter/README]] · Dependencies: [[02-features/file-converter/README]] · [[03-modules/design-system]] · Design standard: [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]] · Architecture: [[03-modules/design-system]]

## 1. Product Overview

File Converter enables fast, accurate conversion across structured office documents, PDFs, spreadsheets, presentations, markup, data formats, subtitles, contacts, and images within a clean two-state studio interface.

### Primary Goals
1. Expose only verified, corpus-tested conversions (`status: "tested"`) from a shared frontend/backend capability registry.
2. Preserve structure, typography, tables, headings, lists, hyperlinks, charts, and embedded images across cross-format document conversions.
3. Deliver clear plain-English feedback with zero internal library or infrastructure leakage.
4. Respect privacy with automatic 1-hour retention limits (`jobTtlMinutes=60`) and user-consented 7-day OAuth sessions for Google Workspace handoffs.

---

## 2. Core Functional Requirements

### 2.1 File Ingestion & Batch Limits
- **Upload Triggers**: Minimal landing pill button (`Select files`), split source dropdown (`This device`, plus planned cloud/clipboard items), full-viewport drag-and-drop overlay, and direct workspace `+ Add Files` / `+ Add More` tile.
- **Batch Limits**: Up to **20 files** per batch, **50 MB** maximum per file (25 MB browser cap for client-side conversions), with disk free-space guardrails (`50 MB` minimum).
- **Format & Folder Guardrails**: Validates binary magic bytes / container structures and rejects folders (`"Folders are not supported yet. Add the files inside."`), empty files, password-protected files, or `not_offered` pairs cleanly on the card.

### 2.2 Per-File Targets & Customization
- **Target Resolution**: Dynamic `/api/file-converter/capabilities` lookup determines `tested` target formats and highlights the highest-scored recommended option.
- **Per-File Customization**: `CustomizeModalComponent` exposes format-applicable options (Layout Fidelity, Keep embedded images, OCR, Page Range, DPI, Page Fit, Worksheets, Flatten JSON, Bitrate, Resolution). Non-applicable custom options are pruned automatically via `pruneApplicableCustomOptions` when target formats change.
- **Legacy `.doc` Output Exclusion**: Reading binary `.doc` inputs is supported; converting **to** `.doc` is removed (`not_offered`) across UI dropdowns, registry configs, and Java enums (`ConversionFormat`).

### 2.3 Inline Rename, Cancellation & Failure Handling
- **Filename Sync**: Renaming on a workspace/output card or inside the Preview modal updates the display name (extension locked), invokes `PATCH /api/file-converter/jobs/{id}/files/{fileId}/rename`, and passes `?filename=` on download/ZIP/platform save so exported filenames always match the latest user edit.
- **Cancellation**: Clicking a card's remove (`X`) button during conversion cancels polling and calls `POST /api/file-converter/jobs/{id}/files/{fileId}/cancel` (or `DELETE /api/file-converter/jobs/{id}` when stopping the last active item).
- **Stall & Failure Recovery**: Polling tracks stalled jobs (`>= 25s` without backend change or `>= 45s` total wait) silently (no slow-conversion warning text) and cancels/surfaces card + accessible `alertdialog` failure popups cleanly.

### 2.4 Preview, Download & Platform Handoff
- **Preview Modal**: Opens within 0.5s from any ready output tile; supports PDF, images, sandboxed HTML, sanitized Markdown, TXT (up to 200 KB with truncation banner), and clean fallback cards for DOCX/ODT/RTF/XLSX/PPTX/SRT/VTT/ZIP.
- **Open In Integrations**: Single-source registry ([platform-registry.config.ts](../../../../client/apps/tool-file-converter/src/config/platform-registry.config.ts)) exposes Google-only actions (`Open in Google Docs`, `Open in Google Sheets`, `Open in Google Slides`), rendering a single direct button when only one platform applies while keeping Markdown preview self-contained in Acklet.

---

## 3. Non-Functional Requirements

- **Security & Archive Hardening**: `SafeArchiveSupport` enforces max `2,500` entries, `25 MB` per entry, `120 MB` total uncompressed size, `120:1` compression ratio, and Zip Slip path traversal protection; HTML inputs strip `<script>`, `<iframe>`, `on*` attributes, `javascript:` URLs, and external SSRF fetches.
- **Encryption & Storage**: Google OAuth tokens are stored encrypted via AES-256-GCM (`PlatformTokenStore`) behind Redis + sliding 7-day `HttpOnly` cookie (`ACKLET_FC_SESSION`).
- **Accessibility & Motion**: Full keyboard focus trapping in modals, `role="button"`/`alertdialog` semantics, WCAG AA contrast (`>= 4.5:1`) in Light & Dark themes, unified `320ms` open / `240ms` close motion tokens, and `prefers-reduced-motion` (`80ms` fade, zero movement).

---

## Related Documents
- [[02-features/file-converter/README]] — Tool Overview
- [features.md](features.md) — Feature Inventory
- [format-matrix.md](format-matrix.md) — Format Support & Signature Matrix
- [api-contract.md](api-contract.md) — Backend API Contract
