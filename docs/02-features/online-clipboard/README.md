---
title: "Online Clipboard"
type: feature
status: done
created: 2026-10-20
last_updated: 2026-12-20
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/motion-system]]"
  - "[[03-modules/feedback-system]]"
  - "[[02-features/online-clipboard/0-Requirements/features]]"
  - "[[02-features/online-clipboard/0-Requirements/requirements]]"
  - "[[02-features/online-clipboard/0-Requirements/library-selection]]"
  - "[[02-features/online-clipboard/0-Requirements/api-contract]]"
  - "[[02-features/online-clipboard/0-Requirements/phased-breakdown]]"
  - "[[02-features/online-clipboard/1-Progress/phase-1-progress]]"
  - "[[02-features/online-clipboard/1-Progress/phase-2-progress]]"
  - "[[02-features/online-clipboard/1-Progress/implementation-log]]"
  - "[[02-features/online-clipboard/1-Progress/issues-and-fixes]]"
  - "[[02-features/online-clipboard/2-Implementation/component-tree]]"
  - "[[02-features/online-clipboard/2-Implementation/service-design]]"
  - "[[02-features/online-clipboard/2-Implementation/styling-guide]]"
  - "[[02-features/online-clipboard/2-Implementation/testing-strategy]]"
  - "[[02-features/online-clipboard/2-Implementation/deployment]]"
  - "[[02-features/online-clipboard/3-Reference/glossary]]"
  - "[[02-features/online-clipboard/3-Reference/faq]]"
  - "[[02-features/online-clipboard/3-Reference/links]]"
  - "[[02-features/online-clipboard/3-Reference/learnings]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[03-modules/backend-core]]"
  - "[[03-modules/integration-and-reliability]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
tags:
  - acklet
  - feature
  - tool
  - online-clipboard
  - e2ee
  - utilities
---

# Online Clipboard

## 1. Basic Information
- **Summary:** Private, zero-signup cross-device clipboard workspace for transferring rich text, interactive links, images, documents, folders (auto-zipped client-side), and large binary files up to 200 MB per file / 500 MB per room with optional default-on `AES-GCM-256` end-to-end encryption.
- **Purpose:** Replaces fragmented messaging/email self-transfers with instant 5-digit Base32 or custom-named rooms synced across tabs and devices. Supersedes retired AirVault per [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]].
- **Scope:**
  - **In scope (Phase 1):** 5-digit Base32 room pairing & QR modal, custom unique room aliases with atomic ditto-copy rename (`__acklet_redirect__` pointer), WYSIWYG text editor (`50 MB` text payload ceiling) with Paste/Copy/Save/Wrap/Refresh/Revisions/Clear controls, `navigator.clipboard.read()` / `window:paste` media & text ingestion, recursive folder drop packaged via zero-dep `ZipBuilder`, SHA-256 deduplication + 5 MB resumable chunked uploads (`200 MB` file / `500 MB` room), Content-Addressable Storage (CAS) with selective GZIP, optimistic locking (`HTTP 409`) conflict resolution, sudden-exit `keepalive` + local draft recovery, `BroadcastChannel` + SSE real-time sync, and `7d`/`15d`/`30d` configurable retention.
  - **Out of scope (Phase 2/3):** Full-text in-document search, client-side Tesseract OCR, direct WebRTC P2P DataChannels, and enterprise RBAC/SSO.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` slug `clipboard`, subdomain `https://clipboard.acklet.com` (`http://clipboard.localhost:4200`), REST/SSE base `/api/v1/clipboard`. Legacy `/tools/app/airvault` redirects to `/tools/clipboard` ([[04-decisions/ADR-002-retire-airvault-to-online-clipboard]]).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `clipboard`
  - `surface:` `tools`
  - `execution_mode:` `hybrid`
  - `code_roots:` `client/apps/tool-online-clipboard/`, `client/packages/tool-registry/src/tools.manifest.ts`, `server/acklet/src/main/java/com/code/acklet/tool/tools/clipboard/`
- **Architecture & Component Map:**
  - Hosted inside `<ts-shell>` (`layout: 'fullBleed'`) from [[03-modules/tool-shell-and-registry]], routed via [[03-modules/subdomain-routing]] and [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]], and backed by [[03-modules/backend-core]] and [[03-modules/integration-and-reliability]].
  - Component hierarchy & reactive signal flows: [[02-features/online-clipboard/2-Implementation/component-tree]].
  - Frontend & backend service architecture: [[02-features/online-clipboard/2-Implementation/service-design]].
  - **Two-Tab Workspace:**
    - **Text & Links:** WYSIWYG rich text canvas (`50 MB` text payload ceiling), interactive auto-links (`target="_blank"`), floating formatting popover, Paste button (`navigator.clipboard.read()`), manual Save state machine (`Saved` / `Dirty` / `Saving` / `Save Failed`) with `Ctrl+S`/`Cmd+S`, sudden-exit `fetch(..., { keepalive: true })` + `localStorage['acklet_draft_text_<code>']`, and dual-layer synchronous `localStorage` + async IndexedDB (`clipboard-db` v2) history.
    - **Files & Images:** Flush `1:1` square grid cards + list view, staggered quick-filter animations (`All`, `Images`, `Files`), sticky header with 16px feather fade, double-click debounced selection, centered floating action bar, native folder drop (`ZipBuilder` via `CompressionStream('deflate-raw')`), concurrent multi-file progress cards, and image lightbox.
  - **Real-Time Sync Tiers:** Tier 1 same-origin `BroadcastChannel('acklet_clipboard_sync')` (0ms), Tier 2 Spring `SseEmitter` (`/shares/{code}/events`), Tier 3 3s reactive polling fallback.
- **Interfaces, APIs & Data Model:**
  - Full REST, resumable chunked upload (`/uploads/init`, `/chunks/{n}`, `/complete`), Range download (`HTTP 206` + RFC 5987 Unicode `Content-Disposition`), rename, revision restore, and SSE contracts: [[02-features/online-clipboard/0-Requirements/api-contract]].
  - Requirements, capacity limits, and phased scope: [[02-features/online-clipboard/0-Requirements/features]], [[02-features/online-clipboard/0-Requirements/requirements]], [[02-features/online-clipboard/0-Requirements/phased-breakdown]].
- **Dependencies & Licensing:** Evaluated in [[02-features/online-clipboard/0-Requirements/library-selection]] — Angular 22 standalone signals, native Web Crypto (`AES-GCM-256` / `PBKDF2`), native `CompressionStream` (`ZipBuilder`), `qrcode`, TipTap/prose editor, Spartan UI / Lucide icons, Spring Boot multipart & CAS storage.
- **Design System, Accessibility & Responsive Constraints:**
  - Standardized on [[03-modules/design-system]] (`tokens.css`), [[03-modules/responsive-design-system]], [[03-modules/motion-system]], [[03-modules/feedback-system]], and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]; detailed tokens in [[02-features/online-clipboard/2-Implementation/styling-guide]].
  - **Mobile (`< 640px`):** Single-row compact header (`ID:` <= 360px), symmetric 50%/50% segmented tabs, 2-row bottom text bar (Row 1: Copy + Save; Row 2: icon-only Wrap, Refresh, Revisions, Clear), 2-line Files header, and `scrollToSection()` reachability to below-the-fold `ts-tool-content`.
- **Security, Privacy & Performance:**
  - Zero-knowledge E2EE (`AES-GCM-256`, 12-byte random IV, keys stored client-side / URL fragment or QR, never sent plaintext to server logs); `ClipboardSecurityUtil` path-traversal sanitization and dangerous extension blocking (`.exe`, `.bat`, `.sh`, etc.); SHA-256 CAS deduplication and integrity verification.
  - Deployment, testing, and references: [[02-features/online-clipboard/2-Implementation/deployment]], [[02-features/online-clipboard/2-Implementation/testing-strategy]], [[02-features/online-clipboard/1-Progress/phase-1-progress]], [[02-features/online-clipboard/1-Progress/phase-2-progress]], [[02-features/online-clipboard/1-Progress/implementation-log]], [[02-features/online-clipboard/1-Progress/issues-and-fixes]], [[02-features/online-clipboard/3-Reference/glossary]], [[02-features/online-clipboard/3-Reference/faq]], [[02-features/online-clipboard/3-Reference/links]], [[02-features/online-clipboard/3-Reference/learnings]].

## 3. Goals
- Enable instant zero-account text, link, folder, and 200 MB file transfers across devices with zero data loss on sudden exit or network drops.
- Maintain strict zero-knowledge E2EE and dual-theme WCAG AA contrast across desktop, tablet, and mobile viewports.

## 4. What We Have Done
- `2026-10-20` — Completed Phase 1 implementation: E2EE (`AES-GCM-256`), 5 MB resumable chunked uploads, CAS storage with selective GZIP, `ZipBuilder` folder zipping, `BroadcastChannel` + SSE sync, optimistic locking (409), atomic rename with ditto-copy, `50 MB` text payload ceiling, `Paste` button & `window:paste`, and 14 unit/integration test suites.
- `2026-12-09` — Migrated hub to Master Template, consolidated unique UI/payload notes from `08-archive/tools/online-clipboard/root-online-clipboard.md`, fixed `3-Reference/links.md`, and linked [[04-decisions/ADR-002-retire-airvault-to-online-clipboard]].
- `2026-12-12` — Implemented **Clipboard Import & Export Manager** (`ClipboardManagerModalComponent`, `DeviceClipboardReaderService`, `clipboard-manager.models.ts`), migration `V63__clipboard_ownership_and_transfer.sql` (`owner_user_id`, `owner_display_name`, `title`, `visibility`, indexes), backend metadata/search/ownership/transfer/ZIP endpoints (`/api/v1/clipboard/shares/search`, `/metadata`, `/settings`, `/import`, `/export`, `/zip`) with CAS reuse, hashed PIN verification, `PUBLIC_CODE` vs `PRIVATE` owner isolation, on-demand-only Remote Search & Recent Clipboards (zero prefetch), explicit Device Clipboard interaction & PNG export conversion, and explicit conflict handling (`SKIP`/`APPEND`/`REPLACE` text, `SKIP`/`RENAME` files).
- `2026-12-16` — Wired full 26-language runtime i18n across `ClipboardComponent`, `ClipboardManagerModalComponent`, `buildLocalizedClipboardCopy` (`clipboard.copy.ts`), `DeviceClipboardReaderService`, `Intl.RelativeTimeFormat` timestamps (`getRelativeTimeString`), and localized item category labels while preserving user-generated `shareCode`, `sharedText`, and `originalName` verbatim (`clipboard-i18n.spec.ts`).
- `2026-12-20` — Detached `ClipboardService`, `ClipboardSearchMetadataDto`, `ClipboardImportExportAndSecurityTest`, `clipboard-manager.models.ts`, and `clipboard-manager-modal.component.ts` from retired `airvault` entities/repositories (`ACKLET`-only source type) when removing AirVault code.

## 5. What Remains
- Phase 2 capabilities remain on hold awaiting Phase 1 production feedback ([[02-features/online-clipboard/1-Progress/phase-2-progress]]).

## 6. What We Need To Do
- Add full Playwright cross-tab sync and 50% chunk-resume E2E regression checks inside `scripts/verify.mjs -C`.

## 7. What Can We Enhance
- Add keyboard-driven file preview navigation (`ArrowLeft`/`ArrowRight`) inside the image lightbox and diff highlighting inside the 409 Compare Versions modal.

## 8. Future Plans
- Phase 2 client-side OCR, syntax-highlighted code mode, full-text in-document search, and optional WebRTC P2P acceleration.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-20 | Removed legacy AirVault fallback queries/DTO markers from Online Clipboard backend and modal types | AirVault code removal cleanup without touching Flyway DB history | `ClipboardService.java`, `ClipboardSearchMetadataDto.java`, `ClipboardImportExportAndSecurityTest.java`, `clipboard-manager.models.ts`, `clipboard-manager-modal.component.ts` | Restore `airvault` branch methods from git history |
| 2026-12-16 | Wired 26-language runtime `ToolI18nService` localization (`buildLocalizedClipboardCopy`, `clipboard.*`, `Intl.RelativeTimeFormat`, `DeviceClipboardReaderService` errors) while keeping `shareCode`/`sharedText`/filenames untranslated; added `clipboard-i18n.spec.ts` ([[03-modules/i18n-system]]) | Translate Online Clipboard toolbar, tabs, modals, manager, and error messages dynamically across all 26 locales without altering UGC or active session state | `client/apps/tool-online-clipboard/src/{clipboard.copy.ts,clipboard.component.*,components/clipboard-manager-modal/*,services/device-clipboard-reader.service.ts,clipboard-i18n.spec.ts}`, `client/public/assets/i18n/*.json` | Revert `ToolI18nService` bindings in `clipboard.copy.ts`, `clipboard.component.*`, `clipboard-manager-modal`, and `device-clipboard-reader.service.ts` |
| 2026-12-12 | Added **Clipboard Import & Export Manager**, ownership/visibility settings, on-demand search & static recent clipboards, explicit device clipboard reader/writer, server CAS transfer & ZIP export (`V63`), and full unit/integration specs | Deliver end-to-end Clipboard Import & Export workflows without duplicating core E2EE/CAS/sync infrastructure | `V63__clipboard_ownership_and_transfer.sql`, `ClipboardController.java`, `ClipboardService.java`, `ClipboardSecurityUtil.java`, `ClipboardManagerModalComponent`, `DeviceClipboardReaderService`, `clipboard-api.service.ts`, `clipboard.component.*`, `ClipboardImportExportAndSecurityTest.java`, `clipboard-manager.spec.ts` | Revert clipboard backend/frontend changes and remove `V63` migration if unused |
| 2026-12-09 | Converted hub to Master Template; merged `50 MB` text ceiling, Paste button, ditto-copy rename, IndexedDB dual history & `scrollToSection()` notes from archive; added 9-key frontmatter across all 19 files; fixed `3-Reference/links.md`; linked `ADR-002` | Phase 2/3 vault restructuring & archive consolidation | `docs/02-features/online-clipboard/**/*.md` | `git checkout -- docs/02-features/online-clipboard/` |
