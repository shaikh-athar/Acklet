---
title: "Background Remover"
type: feature
status: done
created: 2026-12-17
last_updated: 2026-12-22
owner: "acklet-tools"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/watermark-remover/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
tags:
  - acklet
  - feature
  - tool
  - background-remover
  - onnx
  - opencv
---

# Background Remover

## 1. Basic Information
- **Summary:** Server-backed AI background remover with BiRefNet-lite ONNX segmentation (`1024×1024`), U2-Netp fallback (`320×320`), OpenCV boundary alpha matting for hair/fur, edge cleanup/color defringing, instant local browser backdrop recompositing, batch ZIP export, immediate server file purge, and IndexedDB local persistence.
- **Purpose:** Gives users clean, full-resolution transparent cutouts and custom studio backdrops without downscaling the output image or leaving files on the server.
- **Scope:**
  - **In scope:** JPG/PNG/WebP upload (magic-byte verified, EXIF normalized, ICC color profile preserved), max 25 MB / 8000 px longest side, Fast vs Precise (alpha matting) modes, edge cleanup slider + defringe, custom color/gradient/image replacement, interactive before/after slider, batch processing up to 20 images with ZIP download, immediate post-download server purge + IndexedDB browser storage + 5-minute safety TTL.
  - **Out of scope:** Video background removal.
- **Entry Point / URL:** Indexed in [[00-index/features-moc]]; hosted on `tools.acklet.com/background-remover` (`/background-remover`, `/background-remover/upload`, `/background-remover/result`, alias `remove-bg`), with Google Drive & Dropbox import/export, `Ctrl+V` paste validation rejecting unsupported file types, route `<h1>` focus management, `FeedbackContextService`, and shared per-tool logo (`Layers`).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `background-remover`
  - `surface:` `tools` + `server`
  - `execution_mode:` `cloud`
  - `code_roots:` `client/apps/tool-background-remover/`, `client/packages/tool-registry/src/manifests/background-remover.manifest.ts`, `server/acklet/src/main/java/com/code/acklet/bgremover/`, `server/acklet/src/main/java/com/code/acklet/vision/`
- **Pipeline (`BgRemoverPipeline`):**
  1. Read bytes, validate magic bytes (`JPG`, `PNG`, `WebP`), normalize EXIF orientation, preserve ICC color profile.
  2. Run `birefnet-lite.onnx` (`1024×1024`, MIT) or `u2netp.onnx` (`320×320`, Apache-2.0) fallback.
  3. Resize soft mask to original dimensions (`INTER_CUBIC`).
  4. In `precise` mode, run boundary-band alpha matting via OpenCV Joint Guided Filter.
  5. Apply erosion/feathering (`edgeCleanup`) and foreground color defringing, then output 32-bit RGBA PNG or composite onto solid color/gradient/custom image.
- **API Endpoints (`/api/background-remover`):**
  - `POST /api/background-remover/jobs`
  - `GET /api/background-remover/jobs/{id}`
  - `GET /api/background-remover/jobs/{id}/files/{fileId}`
  - `GET /api/background-remover/jobs/{id}/zip`
  - `POST /api/background-remover/jobs/{id}/recomposite`
  - `DELETE /api/background-remover/jobs/{id}`
- **Dependencies & Licensing:** ONNX Runtime (`1.32.0`, MIT), `BiRefNet_lite` (MIT), `U2-Netp` (Apache-2.0), `org.openpnp:opencv` (`4.9.0-0`, Apache-2.0), `metadata-extractor` (`2.22.0`, Apache-2.0). See [LICENSES.md](../../../server/acklet/models/LICENSES.md) and [[07-operations/third-party-notices-and-licenses]].

## 3. Goals
- Produce crisp full-resolution cutouts including fine hair/fur edges with bounded server concurrency, zero long-term server retention (immediate purge after local IndexedDB save), and 100dvh equal-height workspace panels.

## 4. What We Have Done
- `2026-12-17` — Exported `BiRefNet_lite` to ONNX, timed Java ORT inference, implemented `com.code.acklet.vision` + `com.code.acklet.bgremover`, built 3-page Angular app `tool-background-remover`, and added `tests/vision-benchmark/` dataset & PSNR/SSIM benchmark script.
- `2026-12-18` — Refined `tool-background-remover` UI (6 cycling presets per group, removed 1-hour privacy banners & dimension ratio strings, transparent batch stage, strict 100dvh equal-height panels, instant browser canvas recompositing, IndexedDB session caching, immediate server `DELETE` after fetch, and 5-minute backend safety TTL).
- `2026-12-20` — Integrated into `origin/develop` unified `tools.acklet.com` ecosystem: `tools.config.ts`, `Caddyfile`/`Caddyfile.prod` 301 subdomain redirects, Google Drive & Dropbox export on Output, `Ctrl+V` unsupported-file validation across Landing/Upload, route `<title>`/`<h1>` focus management, `FeedbackContextService` (`background_download_success`), and `tool-icon-map.ts` (`Layers`).
- `2026-12-22` — Replaced inline `<ts-error-banner>` notices/errors in `BgRemoverLandingComponent`, `BgRemoverInputComponent`, and `BgRemoverOutputComponent` with shared `@acklet/tool-shell` `ToastService` (`5000ms` fixed overlay, zero layout push).
- `2026-12-23` — Implemented approved Background Remover enhancements (minimal defaults, collapsed `Advanced`): **Auto edge refinement** (`autoEdge=true` Sobel boundary density detection choosing hair/fur matting vs light product cleanup; manual slider moved inside `Advanced`), **Fix mask** editor modal (Keep/Remove brush, size, Undo, `Re-run` reusing stored image with zero re-upload), non-blocking **edge quality note** (`needsEdgeReview`, metrics logged server-side only), **ETA progress label** (`"About N seconds left."` learned locally in `localStorage`), **4 core presets** (`Product (E-commerce)`, `Passport / ID`, `Brand`, `Plain Background`) + `More presets` toggle revealing the existing 18 cycling presets, **Product seller** (`2000×2000`/`1000×1000`, `85%` centered subject, soft blurred drop shadow tagged `-shadow`), **Passport / ID** (`35×45`/`50×70`/custom mm, white/light-blue bg, `300`/`600` DPI, YCrCb head centering + warning fallback, JPG export with KB readout & optional max target KB), **Brand profiles** (IndexedDB-only logo PNG/SVG + background + corner placement), local zero-network **Aspect ratio chips** (`1:1`, `4:5`, `16:9`), **Batch `Apply to all`** + per-image thumbnail/status/`Customize` rows, Landing privacy line, and client-side capability hook (`<= 2 MP`) falling back to secure server with `"Processed in your browser"` / `"Processed on secure server"` label.
- `2026-12-23` — Upgraded Background Remover parity with Watermark Remover: **6 cycling popular presets** at a glance (`3×6 = 18` rotating every `4s` + `More presets` expandable grid), **Output & Input floating zoom rails** (`25%–800%`, `Fit`, `Ctrl/Cmd+Wheel`, pixelated scaling > `100%`), recognizable **Solid Color rainbow picker** on both Input & Output, renamed `Fix mask` → **`Touch Up`** with **default-visible 10-second tooltip** (`TOUCH_UP_TOOLTIP_MS = 10_000`, re-shown on hover/focus), **circular SVG brush cursor** on both Input and Output `Touch Up` canvases, **Input brush toolbar** (`Keep`/`Remove`, size, `Undo`, `Clear`), and **per-image batch filmstrip** on Input & Output with independent saved brush masks, mode/preset/background settings, `Apply to all` button, and optional backend `mask_<index>` + `itemOptions` support.

## 5. What Remains
- Run full 60-image benchmark against live server when PostgreSQL/full runtime is started.

## 6. What We Need To Do
- Track per-category PSNR/SSIM regressions via `tests/vision-benchmark/run_benchmark.py`.

## 7. What Can We Enhance
- Add optional CoreML/CUDA execution provider toggle in `OnnxRuntimeManager` for GPU servers.

## 8. Future Plans
- Add subject-shadow generation for studio product backdrops.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-17 | Added standalone Background Remover backend (`bgremover` + `vision`), ONNX models (`birefnet-lite.onnx`, `u2netp.onnx`), 3-page Angular app (`tool-background-remover`), and benchmark suite | New Acklet Background Remover tool | `server/acklet/src/main/java/com/code/acklet/bgremover/`, `server/acklet/src/main/java/com/code/acklet/vision/`, `client/apps/tool-background-remover/`, `client/packages/tool-registry/`, `docs/02-features/background-remover/README.md` | Remove `bgremover` package, `tool-background-remover` app, and registry/route entries |
| 2026-12-18 | Switched to immediate post-fetch server deletion + IndexedDB persistence + client-side canvas recompositing, 6 cycling landing presets, transparent batch view, and 100dvh equal-height panels | User UI/privacy/viewport refinements | `client/apps/tool-background-remover/`, `server/acklet/.../VisionProperties.java`, `application.yaml`, `background-remover.manifest.ts` | Revert affected `tool-background-remover` and `VisionProperties` edits |
| 2026-12-20 | Made `Cutout Ready` panel & comparison stage transparent, bounded checkerboard inside image frame, fixed Download button hover text contrast & slider icon, added smooth eased progress, recognizable hex color picker, and 10 calm multicolor profile gradients | User visual polish & UX fixes | `client/apps/tool-background-remover/`, `server/acklet/.../BgRemoverPipeline.java`, `docs/02-features/background-remover/README.md` | Revert `bg-remover-*` components/models/state and `BgRemoverPipeline.java` gradient paint edits |
| 2026-12-23 | Upgraded Landing to 6 cycling presets (`3×6`) + expandable `More presets` grid; added Output/Input zoom rails (`25%–800%`), Solid Color rainbow pickers, renamed `Fix mask` → `Touch Up` with 10s default tooltip, circular SVG brush cursors, Input brush toolbar (`Keep`/`Remove`/size/`Undo`/`Clear`), and per-image batch filmstrips with independent saved masks/settings (`mask_<index>` + `itemOptions` backend support) | Match Watermark Remover multi-image & brush ergonomics and complete requested Background Remover polish | `server/acklet/src/main/java/com/code/acklet/bgremover/{BgRemoverController.java,BgRemoverJobService.java}`, `client/apps/tool-background-remover/src/**`, `client/public/assets/i18n/*.json` | Revert listed `bgremover`, `tool-background-remover`, and `i18n/*.json` edits |
| 2026-12-23 | Implemented Parts 1–5 Background Remover enhancements: `autoEdge` hair/fur detection, `needsEdgeReview` soft-edge note, `Fix mask` modal + `customMask` server re-run, 4 core presets + `More presets`, Product (`1:1` `2000`/`1000`, `85%`, `-shadow`), Passport/ID (mm/DPI/KB/target-KB/head-center JPG), IndexedDB Brand profiles, local aspect ratio chips (`1:1`/`4:5`/`16:9`), batch `Apply to all` + per-image `Customize`, privacy line + execution label + browser fallback hook, and local ETA estimate across 26 locales | Minimal-by-default quality, preset, batch, privacy, and ETA improvements without touching Watermark Remover or global toast system | `server/acklet/src/main/java/com/code/acklet/bgremover/{BgRemoverJobDto.java,BgRemoverPipeline.java,BgRemoverJobService.java,BgRemoverController.java}`, `server/acklet/src/test/java/com/code/acklet/bgremover/BgRemoverPipelineTest.java`, `client/apps/tool-background-remover/src/**`, `client/public/assets/i18n/*.json` | Revert listed `bgremover`, `tool-background-remover`, and `i18n/*.json` edits; delete `bg-remover-{brand,canvas}.service.ts` and `bg-remover-enhancements.spec.ts` |
| 2026-12-22 | Replaced inline `<ts-error-banner>` notices/errors in `bg-remover-{landing,input,output}.component.ts` with shared `@acklet/tool-shell` `ToastService` (`5000ms` fixed overlay) | Unify tool toasts as non-shifting global overlays with 5s auto-dismiss | `client/apps/tool-background-remover/src/pages/bg-remover-{landing,input,output}.component.ts`, `docs/02-features/background-remover/README.md` | Restore `<ts-error-banner>` templates and CSS wrappers in `bg-remover-{landing,input,output}.component.ts` |
| 2026-12-23 | Fixed Split Slider misalignment with `alignedOriginalBlob` & `aspect-ratio` lock, reset `aspectRatio` on `Passport`/`Brand`/`Plain` selection, improved Passport bottom-anchoring (~8% top margin) & explicit aspect overrides, added inline Output image rename pill (with ZIP rebuild), removed execution/browser-privacy labels & Download button KB suffix, animated `Touch Up` modal open/close, and attached scrollbars flush to card edges | Fix Passport/Product double-head Split Slider bug, add processed image rename, simplify UI labels, animate Touch Up open/close, and improve scrollbar placement | `bg-remover-{canvas,state}.service.ts`, `bg-remover-{input,output}.component.ts`, `bg-remover-enhancements.spec.ts`, `client/public/assets/i18n/*.json` | Revert listed files and `renameFileAria` keys |
| 2026-12-23 | Replaced `Cutout Ready` heading on Output and static filename heading on Input with click-to-rename filename titles + edit (`pencil`) icon (`renameInputFile` added to `BgRemoverStateService`) | Direct inline filename renaming in place of `Cutout Ready` on both Input and Output | `bg-remover-{input,output}.component.ts`, `bg-remover-state.service.ts`, `bg-remover-enhancements.spec.ts` | Revert listed edits |
| 2026-12-23 | Removed `More presets` / `Hide presets` toggle and duplicate 18-chip bottom grid on Landing; all 22 presets now cycle in balanced 6-chip groups directly inside `POPULAR PRESETS` | Keep Landing clean with no expanded preset wall beneath the privacy line | `bg-remover-landing.component.ts` | Revert `bg-remover-landing.component.ts` |
