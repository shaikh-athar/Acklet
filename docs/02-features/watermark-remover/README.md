---
title: "Watermark Remover"
type: feature
status: done
created: 2026-11-18
last_updated: 2026-12-20
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-converter/README]]"
  - "[[02-features/file-converter/README]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/responsive-design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - acklet
  - feature
  - tool
  - watermark-remover
  - images
  - inpainting
---

# Watermark Remover

## 1. Basic Information
- **Summary:** Server-backed AI watermark remover (`com.code.acklet.wmremover`) and 3-page routed Angular workspace (`/watermark-remover`, `/watermark-remover/upload`, `/watermark-remover/result` on `tools.acklet.com/watermark-remover`) using PaddleOCR (`ppocr-det.onnx`), crop-only LaMa (`lama.onnx`) ONNX inpainting with feathered seam blending, semi-transparent batch layer inversion, synchronized 1×–6× pixel inspection, `Ctrl+V` paste validation, Google Drive & Dropbox import/export, and immediate server cleanup + IndexedDB persistence.
- **Purpose:** Enables creators and designers to remove unwanted text stamps, logos, and tiled watermarks cleanly on-device without cloud uploads or generative hallucinations.
- **Scope:**
  - **In scope:** JPEG/PNG/WebP ingestion (up to 50 MB, 8,192 px edge, 64 MP decompression bomb cap), multi-type watermark detection (`Low`/`Medium`/`High` sensitivity), brush/eraser/rectangle/protect mask tools, Fast/Balanced/Ultra/Detail/Large-8K inpainting modes, objective quality scoring, split/side-by-side/difference-heatmap inspection, batch queue (`MAX_CONCURRENT_BATCH_JOBS = 2`) with `JSZip` export, and JPEG APP1 EXIF preservation.
  - **Out of scope:** Remote GPU neural inference (evaluated LaMa/MAT/ZITS/SD-Inpaint in §2, kept client-side only).
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]. Canonical `TOOLS_CONFIG` / `TOOL_REGISTRY` slug `watermark-remover` (alias `watermark`) on `https://tools.acklet.com/watermark-remover` (`http://tools.localhost:4200/watermark-remover`) with 301 legacy subdomain redirects.

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `watermark-remover`
  - `surface:` `tools` + `server`
  - `execution_mode:` `cloud` (`requiresBackend: true`)
  - `code_roots:` `client/apps/tool-watermark-remover/`, `client/packages/tool-registry/src/manifests/watermark-remover.manifest.ts`, `server/acklet/src/main/java/com/code/acklet/wmremover/`, `server/acklet/src/main/java/com/code/acklet/vision/`
- **Architecture & Component Map:**
  - Hosted inside `<ts-shell>` ([[03-modules/tool-shell-and-registry]]) and served on dedicated subdomain routing ([[03-modules/subdomain-routing]], [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]).
  - **Ingestion & Validation:** Drag-and-drop, file browser, `⌘V`/`Ctrl+V` clipboard paste, and 3 built-in samples (`Coastal Sunset`, `Abstract Studio`, `Minimalist Architecture`). Caps: `52,428,800` bytes (50 MB), `8,192 px` edge, `64,000,000` pixels.
  - **Detection (`WatermarkDetectorService`):** Classifies text banners, circular/glyph stamps, semi-transparent overlays, corner watermarks, repeated/tiled stock marks, and $30^\circ\text{–}60^\circ$ diagonal watermarks with $0\text{–}100\%$ `RectSelection` confidence badges and mandatory user review.
  - **Inpainting (`InpaintingEngineService`):** Multi-scale coarse-to-fine pyramid + Criminisi/Fast-Marching isophote priority ($\text{Priority}(p) = C(p) \cdot (1.0 + |\nabla I^\perp(p)| \cdot 0.02)$) + bilateral seam smoothing + non-destructive `pristineImageData` / `cumulativeProcessedImageData`. Profiles: `Fast` ($7\times7$, 32px), `Balanced` ($9\times9$, 48px), `Ultra-Quality` ($11\times11$, 64px), `Detail Preservation` (sensor grain $\pm 1\text{–}2$), `Large Image (Tiled 8K)`.
  - **Quality & Safety:** [`QualityEvaluatorService`](../../../client/apps/tool-watermark-remover/src/services/quality-evaluator.service.ts) computes Boundary Continuity Index ($60\text{–}100\%$), $\Delta\text{Color}$, and residual high-frequency Laplacian energy with `"Retry (Ultra)"` and unsaved-edit confirmation via [`ConfirmModalComponent`](../../../client/apps/tool-watermark-remover/src/components/confirm-modal/confirm-modal.component.ts).
  - **Batch & Phase 5 Restoration:** [`BatchProcessorService`](../../../client/apps/tool-watermark-remover/src/services/batch-processor.service.ts) (`pending` $\to$ `detecting` $\to$ `detected` $\to$ `processing` $\to$ `completed` / `failed`, max 2 concurrent, 180px thumbnails), [`ZipExportService`](../../../client/apps/tool-watermark-remover/src/services/zip-export.service.ts) (`JSZip` DEFLATE level 6), [`TiledInpaintingService`](../../../client/apps/tool-watermark-remover/src/services/tiled-inpainting.service.ts) ($512\times512$ tiles, 64px Hann feathering, clean-tile skipping), [`SubjectProtectionService`](../../../client/apps/tool-watermark-remover/src/services/subject-protection.service.ts) (RGB+YCbCr skin detection + `P` Protect brush with hard $\text{mask}[p]=0$ immunization), alpha-channel preservation (`src[i+3] < 250`), and [`MetadataPreservationService`](../../../client/apps/tool-watermark-remover/src/services/metadata-preservation.service.ts) (JPEG `0xFFE1` APP1 EXIF re-injection).
- **Interfaces, APIs & Data Model:** Zero backend APIs; comparison views include split slider, synchronized side-by-side zoom/pan (`25%–500%`), full-screen toggle, `"Hold for Original"`, and cyan/magenta difference heatmap (0 unmasked pixel drift).
- **Dependencies & Licensing:** Pure TypeScript image/EXIF engines + `jszip` (`^3.10.1`, MIT/GPLv3 dual) + `@acklet/tool-shell`.
- **Design System, Accessibility & Responsive Constraints:**
  - Implements [[03-modules/design-system]], [[03-modules/responsive-design-system]], and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
  - Keyboard shortcuts: `B` Brush, `R` Rectangle, `E` Eraser, `H`/`Space` Pan, `P` Protect, `[`/`]` brush size, `⌘Z`/`⇧⌘Z` undo/redo, `Delete`/`Backspace` remove region, `⌘0`/`⌘1` zoom fit/100%.
- **Security, Privacy & Performance:**
  - Ephemeral client-side execution; Object URLs and offscreen canvases revoked immediately on removal/cleanup.
  - Export formats: PNG (lossless), JPG ($70\text{–}100\%$, default $92\%$), WebP ($70\text{–}100\%$, default $90\%$) as `[original-name]-cleaned.[ext]`.
  - Verification: `node scripts/verify.mjs -A`, `node scripts/verify.mjs -B`, `cd client && npx vitest run apps/tool-watermark-remover` (83 tests across 17 suites), `npm run check:scope -- tools`.

## 3. Goals
- Deliver authentic, bit-exact-on-unmasked-pixels watermark reconstruction in under 300ms for typical masks with zero server persistence.
- Support high-resolution 8K assets and multi-file batch queues safely on memory-constrained browser tabs.

## 4. What We Have Done
- `2026-11-18` — Shipped Phases 1–5: multi-type watermark detection, Criminisi + pyramid inpainting, objective quality evaluator, batch queue + `JSZip` export, 8K tiled Hann blending, `SubjectProtectionService`, alpha reconstruction, EXIF preservation, and 83 Vitest tests.
- `2026-12-09` — Migrated `watermark-remover` doc to Master Template, replaced legacy root links with Obsidian wikilinks, and converted all 7 absolute `file://` links to relative `../../../client/...` paths.
- `2026-12-17` — Migrated Watermark Remover to a 3-page routed Angular app (`/watermark-remover`, `/watermark-remover/upload`, `/watermark-remover/result`) backed by Java Spring Boot ONNX/OpenCV (`com.code.acklet.wmremover`: PaddleOCR `ppocr-det.onnx` + crop-only `lama.onnx` with feathered paste + batch semi-transparent blend inversion + 1×–6× zoomed comparison).
- `2026-12-18` — Updated `tool-watermark-remover` to match Acklet UI parity: 6 cycling presets per group, removed 1-hour privacy banners and `W×H` dimension ratio labels, transparent batch queue grid, 100dvh equal-height workspace panels, IndexedDB result persistence, and immediate server purge after fetch.
- `2026-12-20` — Added matching smooth eased progress bar, transparent `Watermark Cleaned` panel, valid `arrow-left-right` slider icon, fixed Download hover contrast, removed raw `ms` badge, and integrated with `origin/develop` (`tools.acklet.com`, Google Drive/Dropbox export, `Ctrl+V` unsupported-file validation, route `<h1>` focus management, and `FeedbackContextService`).

## 5. What Remains
- Evaluate optional Web Worker offloading for Ultra-Quality 8K tiled passes on low-core mobile devices.

## 6. What We Need To Do
- Maintain 0 unmasked pixel drift regression checks across future `InpaintingEngineService` optimizations.

## 7. What Can We Enhance
- Add optional client-side ONNX Runtime WebAssembly LaMa fallback for large semantic face/object occlusions (Apache-2.0, opt-in download).

## 8. Future Plans
- Lazy-loaded WebGPU compute shader acceleration for multi-scale patch matching on large masks.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Converted to Master Template, replaced legacy standalone & root doc links with Obsidian wikilinks, converted 7 `file://` URLs to `../../../client/` paths | Phase 2/3 vault migration & link hygiene | `docs/02-features/watermark-remover/README.md` | `git checkout -- docs/02-features/watermark-remover/README.md` |
| 2026-12-17 | Added Java Spring Boot ONNX/OpenCV backend (`wmremover` with `lama.onnx` crop inpainting, `ppocr-det.onnx` OCR, semi-transparent batch blend inversion) and refactored `tool-watermark-remover` to 3-page routed layout | Server-backed LaMa + OCR + zoomed comparison upgrade | `server/acklet/src/main/java/com/code/acklet/wmremover/`, `client/apps/tool-watermark-remover/`, `client/packages/tool-registry/src/manifests/watermark-remover.manifest.ts` | `git checkout` affected `wmremover`, `tool-watermark-remover`, and manifest files |
| 2026-12-18 | Refined `tool-watermark-remover` UI (6 cycling presets per group, 100dvh equal-height panels, transparent batch queue, size-only labels, removed 1-hour privacy guarantees, IndexedDB storage + immediate server purge) | User UI/privacy/viewport refinements | `client/apps/tool-watermark-remover/`, `client/packages/tool-registry/src/manifests/watermark-remover.manifest.ts`, `docs/02-features/watermark-remover/README.md` | Revert affected `tool-watermark-remover` and manifest edits |
| 2026-12-20 | Added smooth eased progress curve, transparent output panel, valid slider icon, Download hover text contrast fix, and removed raw `ms` badge | UI parity & contrast fix | `client/apps/tool-watermark-remover/src/services/wm-remover-state.service.ts`, `client/apps/tool-watermark-remover/src/pages/wm-remover-output.component.ts` | Revert `wm-remover-state.service.ts` and `wm-remover-output.component.ts` edits |
