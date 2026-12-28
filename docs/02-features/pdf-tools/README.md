---
title: "Separated PDF Tools (Merge, Split, Compress & Organize)"
type: feature
status: done
created: 2026-11-15
last_updated: 2026-12-17
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[04-decisions/ADR-005-pdf-password-qpdf-wasm]]"
  - "[[07-operations/spikes/pdf-password-spike-report]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - tool
  - pdf-tools
  - pdf-merge
  - pdf-split
  - pdf-compress
  - pdf-organize
---

# Separated PDF Tools (Merge, Split, Compress & Organize)

## 1. Basic Information
- **Summary:** Five dedicated PDF tools (`pdf-merge`, `pdf-split`, `pdf-compress`, `pdf-organize`, `pdf-crop`) hosted in `client/apps/tool-pdf/`, sharing a unified 3-view workspace (`Landing` → `Input Workspace` → `Result View`) and running 100% in browser memory.
- **Purpose:** Lets users merge, reorder, rotate, delete, crop, split, extract, clean blank pages, add output marks, and compress PDF documents privately without uploading confidential files to a server.
- **Scope:**
  - **In scope:** Subdomain/path-separated Merge, Split, Compress, Organize, and Crop (with Rotate) experiences; custom page-sequence merge expressions with autocomplete and file-name badges; interactive `pdfjs-dist` thumbnail Page Editor (rotate, delete/undo, drag reorder, Shift+click / Space range picking, plus Organize quick actions and Crop per-page rotation fine-tuning); visual 8-handle Crop box with `mm`/`%` two-way sync and rotation coordinate conversion (`core/crop-geometry.ts`); in-place system PDF preview overlay; optional output marks (page numbers, headers, watermarks) and 3-gate blank page removal (Merge/Split); and in-memory RAM handoff across PDF tools.
  - **Out of scope (pending approval):** WASM AES-256 PDF password unlock/protect UI wiring (evaluated in [[07-operations/spikes/pdf-password-spike-report]] and [[04-decisions/ADR-005-pdf-password-qpdf-wasm]]), bookmarks from file names, saved merge presets, and auto-detect margin / aspect-ratio crop v2 features.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOL_REGISTRY` IDs `pdf-merge`, `pdf-split`, `pdf-compress`, `pdf-organize`, `pdf-crop`:
  - **PDF Merge:** `https://pdf-merge.acklet.com` (`pdf-merge.localhost:4200`, also `/pdf-merge` and `/tools/pdf-merge`)
  - **PDF Split:** `https://pdf-split.acklet.com` (`pdf-split.localhost:4200`, also `/pdf-split` and `/tools/pdf-split`)
  - **PDF Compress:** `https://pdf-compress.acklet.com` (`pdf-compress.localhost:4200`, also `/pdf-compress` and `/tools/pdf-compress`)
  - **PDF Organize:** `https://pdf-organize.acklet.com` (`pdf-organize.localhost:4200`, also `/pdf-organize` and `/tools/pdf-organize`)
  - **PDF Crop:** `https://pdf-crop.acklet.com` (`pdf-crop.localhost:4200`, also `/pdf-crop` and `/tools/pdf-crop`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `pdf-merge`, `pdf-split`, `pdf-compress`, `pdf-organize`, `pdf-crop`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:` `client/apps/tool-pdf/src/`, `client/packages/tool-shell/src/`, `client/packages/shared/src/`
- **Architecture & Component Map:**
  - **Subdomain Dispatch:** Resolved dynamically from [subdomain.util.ts](../../../client/packages/shared/src/subdomain.util.ts) and [pdf-tools.config.ts](../../../client/apps/tool-pdf/src/config/pdf-tools.config.ts) per [[03-modules/subdomain-routing]] and [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
  - **Shared Shell Components (`@acklet/tool-shell`, [[03-modules/tool-shell-and-registry]]):**
    1. `ToolShellComponent` ([ts-tool-shell.component.ts](../../../client/packages/tool-shell/src/components/shell/ts-tool-shell.component.ts)) — wraps `ToolLayoutComponent` (`ts-shell` + `ts-topbar` + `ts-theme-toggle`), rails, `showInfoTabs`, and `fullHeightLanding`.
    2. `ToolHeroComponent` ([tool-hero.component.ts](../../../client/packages/tool-shell/src/components/tool-suite/tool-hero.component.ts)) — rotating accent headlines, `"Select files"` dropdown CTA, limits copy, `DropZoneDirective`, and `ChipGridComponent`.
    3. `RotatingHeadingComponent` ([rotating-heading.component.ts](../../../client/packages/tool-shell/src/components/tool-suite/rotating-heading.component.ts)).
    4. `ChipGridComponent` ([chip-grid.component.ts](../../../client/packages/tool-shell/src/components/tool-suite/chip-grid.component.ts)).
    5. `DropZoneDirective` ([drop-zone.directive.ts](../../../client/packages/tool-shell/src/directives/drop-zone.directive.ts)).
    6. `ToolInfoTabsComponent` ([tool-info-tabs.component.ts](../../../client/packages/tool-shell/src/components/tool-suite/tool-info-tabs.component.ts)).
    7. `AdSlotComponent` ([tool-ad-slot.component.ts](../../../client/packages/tool-shell/src/components/ad-slot/tool-ad-slot.component.ts)).
  - **Thin Pages, Services & Pure Engines (`client/apps/tool-pdf/src/`):**
    - Pages: `PdfMergePageComponent` ([pdf-merge-page.component.ts](../../../client/apps/tool-pdf/src/pages/pdf-merge-page.component.ts)), `PdfSplitPageComponent` ([pdf-split-page.component.ts](../../../client/apps/tool-pdf/src/pages/pdf-split-page.component.ts)), `PdfCompressPageComponent` ([pdf-compress-page.component.ts](../../../client/apps/tool-pdf/src/pages/pdf-compress-page.component.ts)), `PdfOrganizePageComponent` ([pdf-organize-page.component.ts](../../../client/apps/tool-pdf/src/pages/pdf-organize-page.component.ts)), `PdfCropPageComponent` ([pdf-crop-page.component.ts](../../../client/apps/tool-pdf/src/pages/pdf-crop-page.component.ts)).
    - Config & Validation: [pdf-tools.config.ts](../../../client/apps/tool-pdf/src/config/pdf-tools.config.ts) (`20` files max for Merge, `50 MB` each, `500` pages max) and [pdf-validation.ts](../../../client/apps/tool-pdf/src/services/pdf-validation.ts).
    - Operation services: `MergeService` ([merge.service.ts](../../../client/apps/tool-pdf/src/services/merge.service.ts)), `SplitService` ([split.service.ts](../../../client/apps/tool-pdf/src/services/split.service.ts)), `CompressService` ([compress.service.ts](../../../client/apps/tool-pdf/src/services/compress.service.ts)), `OrganizeService` ([organize.service.ts](../../../client/apps/tool-pdf/src/services/organize.service.ts)), `CropService` ([crop.service.ts](../../../client/apps/tool-pdf/src/services/crop.service.ts)).
    - Pure PDF engines: `mergePdfs` ([merge.ts](../../../client/apps/tool-pdf/src/core/merge.ts)), `splitPdf` ([split.ts](../../../client/apps/tool-pdf/src/core/split.ts)), `compressPdf` ([compress.ts](../../../client/apps/tool-pdf/src/core/compress.ts)), `organizePdf` ([organize.ts](../../../client/apps/tool-pdf/src/core/organize.ts)), `cropPdf` ([crop.ts](../../../client/apps/tool-pdf/src/core/crop.ts)), `computeUnrotatedCropBox` ([crop-geometry.ts](../../../client/apps/tool-pdf/src/core/crop-geometry.ts)).
    - Advanced editing & output modules: [pdf-system-preview-overlay.component.ts](../../../client/apps/tool-pdf/src/components/pdf-system-preview-overlay.component.ts), [pdf-page-editor.component.ts](../../../client/apps/tool-pdf/src/components/pdf-page-editor.component.ts), [pdf-thumbnails.ts](../../../client/apps/tool-pdf/src/core/pdf-thumbnails.ts), [pdf-common.ts](../../../client/apps/tool-pdf/src/core/pdf-common.ts), [pdf-output-options.component.ts](../../../client/apps/tool-pdf/src/components/pdf-output-options.component.ts), [pdf-output-marks.ts](../../../client/apps/tool-pdf/src/core/pdf-output-marks.ts), [pdf-blank-pages.ts](../../../client/apps/tool-pdf/src/core/pdf-blank-pages.ts).
    - Session RAM Handoff: Wired in [app.component.ts](../../../client/apps/tool-pdf/src/app/app.component.ts) via `FileTransferService` / `postMessage` (`ACKLET_PDF_READY` / `ACKLET_PDF_HANDOFF`).
- **Interfaces, APIs & Data Model:** Zero server APIs; non-destructive `PdfPagePlanEntry[]` transforms drive Merge/Split execution, and 3-gate blank detection checks text content, annotations/resources, and low-res (~100px) pixel luminance (`>= 99.5%` RGB > 245).
- **Dependencies & Licensing:** `pdf-lib` (`^1.17.1`, MIT), `pdfjs-dist` (`^6.5.438`, Apache-2.0), `jszip` (`^3.10.1`, MIT/GPLv3 dual — MIT option). Future password protection evaluated with `@neslinesli93/qpdf-wasm` in [[07-operations/spikes/pdf-password-spike-report]] and [pdf-password-poc.mjs](../../07-operations/spikes/pdf-password-poc.mjs).
- **Design System, Accessibility & Responsive Constraints:**
  - Global `--ts-btn-gap: 8px` (`inline-flex`), bordered `hlmInput`, and translucent glass tokens (`--ts-glass`, `--ts-blur`, `--ts-edge`, `--ts-shadow`) defined across [tokens.css](../../../client/packages/tool-shell/src/styles/tokens.css), [base.css](../../../client/packages/tool-shell/src/styles/base.css), [hlm-button.ts](../../../client/packages/tool-shell/src/helm/button/hlm-button.ts), [ts-topbar.component.ts](../../../client/packages/tool-shell/src/components/topbar/ts-topbar.component.ts), [result-card.component.ts](../../../client/packages/tool-shell/src/components/ui/result-card/result-card.component.ts), [styles.css](../../../client/apps/tool-pdf/src/styles.css), and [pdf-workspace.styles.ts](../../../client/apps/tool-pdf/src/pages/pdf-workspace.styles.ts).
  - Follows [[03-modules/design-system]], [[03-modules/responsive-design-system]], and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
- **Security, Privacy & Performance:**
  - 100% browser memory execution; Blob URLs revoked on `Start over` or `ngOnDestroy`; in-memory `FileTransferService` clears on reset.
  - Build/verify: `cd client && npx ng build tool-pdf && npm start` and `node scripts/verify.mjs -B --app=tool-pdf`.

## 3. Goals
- Deliver fast, private, subdomain-isolated Merge, Split, and Compress PDF workflows with shared `@acklet/tool-shell` primitives.
- Keep complex features (custom merge expressions, page editing, output marks, blank-page removal) progressively disclosed without cluttering the landing dropzone.

## 4. What We Have Done
- `2026-11-15` — Shipped separated `tool-pdf` subdomains (`pdf-merge`, `pdf-split`, `pdf-compress`), extracted shared `@acklet/tool-shell` hero/tabs/dropzone primitives, and wired unified 3-view flow with RAM handoff.
- `2026-12-08` — Added `PdfPageEditorComponent` (`pdfjs-dist` lazy thumbnails), `PdfOutputOptionsComponent` (page numbers, headers, watermarks), `pdf-blank-pages.ts`, and completed the PDF password spike ([[07-operations/spikes/pdf-password-spike-report]] / [[04-decisions/ADR-005-pdf-password-qpdf-wasm]]).
- `2026-12-09` — Migrated `pdf-tools` documentation to `02-features/pdf-tools/README.md`, converting all 20 legacy local `file://` URLs and relative paths to portable monorepo paths.
- `2026-12-17` — Added **PDF Organize** (`pdf-organize`) in `tool-pdf` (`organize.ts`, `organize.service.ts`, `PdfOrganizePageComponent`), extended `PdfPageEditorComponent` with `organizeMode`, `reverseOrder`, `rotateAll`, `Original page N` labels, `150ms` touch long-press drag handle, and `44px` touch move controls, and added `fullScreenMobile` to `PdfSystemPreviewOverlayComponent`.
- `2026-12-17` — Structured `PdfCropPageComponent` per-page fine-tuning into a dedicated full-width `Fine-tune` tab (`Crop | Rotate | Fine-tune`), removed dev score breakdown UI from `TsNextStepSuggestionsComponent`, and unified `PdfOrganizeIconComponent` and `PdfCropIconComponent` with animated folded-document PDF motifs matching Merge/Split/Compress.
- `2026-12-17` — Added **PDF Crop** (`pdf-crop`, including **Rotate** section) in `tool-pdf` (`crop-geometry.ts`, `crop.ts`, `crop.service.ts`, `PdfCropPageComponent`), extended `PdfPageEditorComponent` with `rotateOnlyMode` for per-page rotation fine-tuning, and added `renderPdfPagePreview` in `pdf-thumbnails.ts`.

## 5. What Remains
- Implement WASM AES-256 PDF unlock/protect UI wiring once [[04-decisions/ADR-005-pdf-password-qpdf-wasm]] rollout is approved.
- Implement bookmarks generated from merged source filenames and saved merge presets.

## 6. What We Need To Do
- Wire `@neslinesli93/qpdf-wasm` behind lazy dynamic import for encrypted PDF handling in Merge/Split/Compress.

## 7. What Can We Enhance
- Add keyboard reordering shortcuts (`Alt+Up` / `Alt+Down`) inside `PdfPageEditorComponent` and preset compression target preview sizes.

## 8. Future Plans
- Client-side PDF-to-image rasterization and page-level OCR integration, building on [[04-decisions/ADR-005-pdf-password-qpdf-wasm]].

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Converted 20 legacy local `file://` URLs and broken `../client/` links to `../../../client/` paths; linked `ADR-005` & spike report; formatted to Master Template | Phase 2/3 vault migration & link hygiene | `docs/02-features/pdf-tools/README.md` | `git checkout -- docs/02-features/pdf-tools/README.md` |
| 2026-12-17 | Added PDF Organize (`pdf-organize`) tool, manifest, config, routes, `needs-feature` SEO ops, `organize.ts`, `organize.service.ts`, `PdfOrganizePageComponent`, `PdfPageEditorComponent` `organizeMode`, `150ms` touch hold, and `pdf-organize.spec.ts` | New PDF Organize tool requirement | `client/packages/tool-registry/src/manifests/pdf.manifest.ts`, `client/packages/tool-registry/src/tools.manifest.ts`, `client/packages/shared/src/{tools.config.ts,operations.config.ts,subdomain.util.spec.ts}`, `client/packages/tool-shell/src/{components/icon/ts-icon-map.ts,services/tool-theme.service.ts,config/feedback.config.ts,hub/hub-home.component.ts}`, `client/apps/tool-pdf/src/**`, `client/src/{main.ts,app/app.routes.ts,app/shared/components/icon/icon.ts,app/shared/icons/*}`, `docs/**` | Revert `pdf-organize` entries across manifests, config, routes, `tool-pdf`, portal bootstrap/icons, and delete `organize.ts`, `organize.service.ts`, `pdf-organize-page.component.ts`, `pdf-organize.spec.ts`, `pdf-organize-icon.component.ts` |
| 2026-12-17 | Added PDF Crop (`pdf-crop`, including Rotate) tool, manifest, config, routes, `needs-feature` SEO ops, `crop-geometry.ts`, `crop.ts`, `crop.service.ts`, `PdfCropPageComponent`, `rotateOnlyMode`, `renderPdfPagePreview`, `crop-geometry.spec.ts`, and `pdf-crop.spec.ts` | New PDF Crop + Rotate tool requirement | `client/packages/tool-registry/src/{manifests/pdf.manifest.ts,tools.manifest.ts}`, `client/packages/shared/src/{tools.config.ts,operations.config.ts,subdomain.util.spec.ts}`, `client/packages/tool-shell/src/{components/icon/ts-icon-map.ts,services/tool-theme.service.ts,config/feedback.config.ts,hub/hub-home.component.ts}`, `client/apps/tool-pdf/src/**`, `client/src/{main.ts,app/app.routes.ts,app/shared/components/icon/icon.ts,app/shared/icons/*}`, `docs/**` | Revert `pdf-crop` entries across manifests, config, routes, `tool-pdf`, portal bootstrap/icons, and delete `crop-geometry.ts`, `crop.ts`, `crop.service.ts`, `pdf-crop-page.component.ts`, `crop-geometry.spec.ts`, `pdf-crop.spec.ts`, `pdf-crop-icon.component.ts` |
