---
title: "Video Trimmer & GIF Maker"
type: feature
status: done
created: 2026-12-23
last_updated: 2026-12-25
owner: "tools-team"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/audio-tools/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - acklet
  - tools
  - video
  - gif
  - ffmpeg-wasm
---

# Video Trimmer & GIF Maker

## 1. Basic Information
- **Summary:** Client-side video trimmer and GIF converter for MP4, MOV, and WebM clips powered by single-threaded `ffmpeg.wasm`.
- **Purpose:** Let users trim videos or create size-targeted GIFs in their browser with zero server uploads.
- **Scope:** Single-page stateful Video Trimmer & GIF Maker (`hero` -> `editor` -> `result`) under `/video-trimmer` (`tool-video-trimmer`), aligned with Acklet legacy tools (`image-converter` hero, split `Select files` source dropdown, `POPULAR OPTIONS` 3×2 `<ts-chip-grid>`, drag-drop, `Ctrl/Cmd+V` paste, `Ctrl/Cmd+C` copy, shared `downloadBlob`).
- **Entry Point / URL:** `https://tools.acklet.com/video-trimmer` (`http://tools.localhost:4200/video-trimmer`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `video-trimmer`
  - `surface:` `tools` (`client/apps/tool-video-trimmer/`) + `shared` registration
  - `execution_mode:` `browser`
  - `code_roots:` `client/apps/tool-video-trimmer/`, `client/packages/tool-registry/src/manifests/video-trimmer.manifest.ts`
- **Architecture & Component Map:** Lazy-loaded standalone single-page `VideoTrimmerComponent` inside `<ts-shell>` (without `Related` tab or multi-step bar), backed by pure in-memory signal store (`VideoTrimmerStateService`), single-init `VideoFfmpegService`, shared `@acklet/tool-shell` primitives (`ChipGridComponent`, `DropZoneDirective`, `TsCloudSourceItemComponent`, `ToastService`) + `@acklet/shared` (`downloadBlob`), and pure utilities (`presets.ts`, `estimate.ts`, `validation.ts`, `format.ts`).
- **Dependencies & Licensing:** `@ffmpeg/ffmpeg` (`0.12.15`), `@ffmpeg/util` (`0.12.2`), `@ffmpeg/core` (`0.12.10`, single-threaded local bundle at `assets/ffmpeg/`).
- **Security, Privacy & Performance:** 100% browser processing (no file uploads), zero `localStorage`/`sessionStorage`, 150 MB / 3 min safety limits, object URL revocation on replace/reset/destroy, and in-flight abort on route leave.

## 3. Goals
- Fast, private, deterministic video trimming and GIF creation with live frame/size estimates and accessible keyboard shortcuts.

## 4. What We Have Done
- `2026-12-23` — Implemented `tool-video-trimmer` Angular app, registered `video-trimmer` across `TOOLS_CONFIG`, `TOOL_REGISTRY`, `tool-icon-map`, `ts-icon-map`, `feedback.config`, `main.ts`, `app.routes.ts`, `angular.json`, and `Caddyfile`, and verified Vitest specs + production builds.
- `2026-12-24` — Split into separate **Video Editor** (`/video-trimmer`) and **GIF Maker** (`/gif-maker`, `[[02-features/gif-maker/README]]`) tools; added WYSIWYG aspect crops (`16:9`, `9:16`, `1:1`, `4:5`), speed scaling (`0.5×–2×`), mute toggle, fade transitions, WebM export, and instant `Frame PNG` snapshot in Video Editor.
- `2026-12-25` — Enhanced Video Editor & Shared Core: added conditional `MP3`/`M4A` audio extract (hidden with clear note on silent clips), collapsible **Advanced** panel (`1080p`/`720p`/`480p`/`Original` resize, `90°` rotate + H/V flip with live CSS preview, interactive drag-to-crop box, 0%–200% live playback volume boost, merge up to 5 clips with drag/button reorder and mismatch resize prompt), `Cover PNG` timeline snapshot button, 20-step in-memory undo/redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`), `?` keyboard shortcuts modal, session recent files chips (last 3), mid-job Cancel processing + URL cleanup, and `ToolEventService` lifecycle telemetry (`file-loaded`, `operation-completed`, `output-ready`).
- `2026-12-25` — Redesigned Video Editor UI (`/video-trimmer`): reused `HlmButton`, `HlmInput`, segmented controls, toggle switches, strict `--ts-space-{4,8,12,16,24}` / `--ts-type-*` scale, and Lucide-only `<ts-icon>` (`play`, `pause`, `volume-2`, `volume-1`, `volume-x`, `image`, `circle-alert`, `undo`, `redo`, `rotate-cw`, `flip-horizontal`, `flip-vertical`, `pencil`, `help-circle`, `refresh-cw`, `rotate-ccw`); added inline editable filename with Enter/Escape/Blur (updating downloaded output filenames), resolution/size/duration metadata, pinned 380px settings column with all 12 sections visible (no Advanced collapse) scrolling internally above a docked status + Export footer inside `100dvh`, and clean single-row transport + vertical stack on `375px` mobile.
- `2026-12-25` — Refined **Video Editor** (`/video-trimmer`) polish & shipped new single-threaded `ffmpeg.wasm` capabilities (after runtime `-filters` verification on `assets/ffmpeg/ffmpeg-core.wasm`): kept filename row strictly to editable name + pencil icon; tightened transport & header action gaps; moved `Full clip` into the timeline toolbar aligned with `In`/`Out`; added visible `"Mute audio"` label on Audio toggle; removed `"Re-encode pipeline active..."` status text; moved **Merge clips** directly under **Output**; added **Cleanup** (`Detect idle start/end` frame-delta detector in `lib/cleanup.ts` + live-preview `Blur region` via `split+crop+gblur+overlay`), **Speed ramp** preset (`0.5× → 1× → 1.75×`), **Loudness normalization** (`Off` / `YouTube -14 LUFS` / `Podcast -16 LUFS` via `loudnorm`), **Aspect pad with blur** (`Pad with blur` keeping full frame), **Batch export MP4 + WebM** (`-pix_fmt yuv420p` WebM fix & dual Result download actions), in-memory **Chapter markers** (`+ Marker`, inline rename, delete, `Export .txt`), and **Frame-accurate timeline zoom** (`1×`–`8×` with high-zoom frame grid). Verified `vidstabdetect`/`vidstabtransform` absent in bundled `ffmpeg-core.wasm` and skipped **Stabilize**.

- `2026-12-26` — Removed the custom `.hero-drop-overlay` and `.vt-page-wrapper.is-drag-over` outline from `VideoTrimmerComponent` so file drags across `/video-trimmer` and `/gif-maker` use only the shared `<ts-shell>` `.ts-universal-drag-overlay` (`Land here...`).

- `2026-12-26` — Added output filename display + inline click-to-rename (`renameOutput`, preserved extensions and synced batch/Download/Copy filenames) to the Result card, enforced a `30 MB` binary copy limit on Result **Copy**, added Chromium Web Custom Format (`web <mime>`) + filename clipboard write fallback with `<= 30 MB` round-trip clipboard paste support, and updated docs/tests.

- `2026-12-26` — Fixed MOV/screen-recording Blur annotation MP4 export (`Output with label '0:a' does not exist`) by mapping pass-through input audio with `-map 0:a?` (using `[pad]` only when an audio filter pad exists), normalizing filtergraph pixel format via `format=yuv420p`, clamping `boxblur` luma/chroma radii safely for `yuv420p`, and broadening the no-audio retry guard; replaced all inline Hero/Editor/Result banners (`<app-vt-error-banner>` and `.vt-note-banner`) with bottom-right 5-second `ToastService` notifications (hover-to-pause enabled, zero layout push) and scrubbed technical FFmpeg/WASM strings from user-facing messages while routing detailed logs to `console.error`/`console.warn`.

- `2026-12-26` — Fixed Video Editor workspace scrolling, Start over controls, Result video player showcase, overlapping annotation selection borders, and immediate single-click preview selection: enabled desktop vertical scrolling in `.vt-page-wrapper.is-active-workspace`, added visible scrollbar + minimum height floor on shorter laptop viewports, and switched `.vt-output-wrap` to `margin: auto` so both short Editor windows and tall Result + Next Steps pages scroll cleanly without clipping; styled both Editor header `Start over` (`variant="outline"`) and Result `Start over` (`vt-btn-secondary` matching sibling action buttons); unified Result video playback with `<app-vt-video-player [playbackOnly]="true">` (snug aspect-fit frame, interactive scrubber, Play/Pause, Volume/Mute, time readout, responsive `375px` wrapping); split `drawAnnotationCanvas()` into two passes so selected annotation borders & all 8 resize handles always render on top of overlapping annotations; and fixed single-click preview selection before touching the list (`Select` tool never toggles off to `null`, single-clicks in draw mode select hit annotations cleanly, and `onNativePlay`/`onNativePause` emit `timeUpdate` to stay synced).

## 5. What Remains
- Smart next-step suggestions listener consuming `ToolEventService` events from `@acklet/tool-shell`.

## 6. What We Need To Do
- Gather user feedback after launch on target-size GIF quality presets.

## 7. What Can We Enhance
- Add 9:16 vertical crop preset for Reels/Shorts and reverse/boomerang GIF option.

## 8. Future Plans
- Optional cloud export integration via `@acklet/tool-shell` cloud connectors.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-26 | Removed custom `.hero-drop-overlay` so drags use only shared `<ts-shell>` `.ts-universal-drag-overlay` (`Land here...`) | Match shared Acklet universal drag-and-drop overlay | `client/apps/tool-video-trimmer/src/pages/video-trimmer.component.ts`, `docs/**` | Restore `.hero-drop-overlay` template and CSS in `video-trimmer.component.ts` |
| 2026-12-26 | Added Result filename display & inline rename (`renameOutput`), `30 MB` copy size guard, and binary file clipboard copy (`web <mime>` fallback + `web video/*` paste) | Show and allow renaming output files on Result screen and copy binary output files `<= 30 MB` on Copy | `client/apps/tool-video-trimmer/src/{pages/video-trimmer.component.ts,services/video-trimmer-state.service*,config/video-trimmer.content.ts}`, `docs/**` | Revert `2026-12-26` Result rename & clipboard file copy edits |
| 2026-12-26 | Fixed `-map 0:a?` audio passthrough in `-filter_complex`, `boxblur` chroma radius clamping, `format=yuv420p`, bottom-right 5s error/status toasts replacing inline banners, and console-only technical debug logging | Fix `2874×1660` MOV + Blur export failure, reclaim layout space by using bottom-right 5s toasts, and hide technical jargon from UI | `client/apps/tool-video-trimmer/src/{services/video-ffmpeg.service.ts,pages/video-trimmer.component.ts,app/app.component.ts,config/video-trimmer.content.ts}`, `docs/**` | Revert `2026-12-26` toast/ffmpeg fixes |
| 2026-12-26 | Fixed workspace & Result scrolling, unified Start over outline UI, reused `<app-vt-video-player [playbackOnly]="true">` on Result, rendered selected annotation border + handles on top in pass 2, and fixed direct preview click selection | User UX report: scroll cutoff, unstyled Start over, Result video presentation, overlapping annotation border clipping, and first-click preview selection | `client/apps/tool-video-trimmer/src/pages/video-trimmer.component.ts`, `client/apps/tool-video-trimmer/src/components/video-player.component.ts`, `client/apps/tool-video-trimmer/src/components/video-editor-settings.component.ts`, `docs/**` | Revert `2026-12-26` fixes in those three component files |
| 2026-12-26 | Refined Video Editor manual Crop workflow, single-click selection/resize/move, collapsible Annotate frame, rename tooltip/hover alignment, full-frame `object-fit: contain`, and status line removal | User refinement prompt Steps 2–8 | `client/apps/tool-video-trimmer/**`, `docs/**` | Revert `2026-12-26` edits in `tool-video-trimmer` |
| 2026-12-25 | Polished Video Editor layout and added Cleanup (idle trim + blur region), Speed ramp, Loudness, Aspect pad, Batch MP4+WebM export, Chapter markers, and Timeline zoom (`vidstab` skipped — absent in bundled WASM) | Prompt Step 2–4 layout polish and verified browser-only features | `client/apps/tool-video-trimmer/**`, `docs/**` | Revert `2026-12-25` refinement edits and delete `lib/cleanup*.ts` |
| 2026-12-25 | Redesigned Video Editor workspace UI (inline filename rename, Lucide-only controls, all-visible 12-section 380px panel, `100dvh` no-scroll + `375px` stack) | Visual/interaction cleanup without changing FFmpeg commands or processing features | `client/apps/tool-video-trimmer/**`, `client/packages/tool-shell/src/components/icon/ts-icon-map.ts`, `docs/**` | Revert `2026-12-25` UI redesign commits on `tool-video-trimmer` & `ts-icon-map.ts` |
| 2026-12-25 | Added Video Editor enhancements, shared recent files/cancel/shortcuts overlay, and `ToolEventService` lifecycle events | Step 2–5 enhancements across `tool-video-trimmer` and `@acklet/tool-shell` while keeping `100dvh` no-scroll layout | `client/apps/tool-video-trimmer/**`, `client/packages/tool-shell/src/{index.ts,services/tool-event.service*}`, `docs/**` | Revert `2026-12-25` edits and delete `tool-event.service.ts` + `shortcuts-modal.component.ts` |
| 2026-12-24 | Separated `video-trimmer` (Video Editor) and `gif-maker` (GIF Maker) tools + pro features | Separate tools on Hub & dedicated landing pages with crop, speed, mute, fades, WebM, PNG frame snap, boomerang GIF, palette dithering, and captions | `client/apps/tool-video-trimmer/**`, `client/packages/{shared,tool-registry,tool-shell}/**`, `docs/**` | Revert `2026-12-24` split & restore combined UI |
| 2026-12-23 | Added `tool-video-trimmer` (`Video Trimmer & GIF Maker`) app, registry entries, icons, tests, and docs | New local-first video trimmer & GIF maker tool | `client/apps/tool-video-trimmer/**`, `client/packages/{shared,tool-registry,tool-shell}/**`, `client/src/{main.ts,app/app.routes.ts,app/shared/icons/*}`, `client/angular.json`, `Caddyfile`, `docs/**` | Remove `client/apps/tool-video-trimmer/`, revert registry/routing/icon/angular.json entries, and archive doc |
| 2026-12-23 | Aligned `tool-video-trimmer` UI/UX with `image-converter` | Single-page state layout, split button + cloud dropdown, 3×2 pill chips, paste/copy/download parity, remove stepbar & Related tab | `client/apps/tool-video-trimmer/**`, `client/packages/tool-registry/src/manifests/video-trimmer.manifest.ts`, `docs/**` | Restore 3-route pages/presets and manifest `related`/`suggestedTools` |
