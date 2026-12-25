---
title: "GIF Maker"
type: feature
status: done
created: 2026-12-24
last_updated: 2026-12-25
owner: "tools-team"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/video-trimmer/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
tags:
  - acklet
  - tools
  - gif
  - boomerang
  - ffmpeg-wasm
---

# GIF Maker

## 1. Basic Information
- **Summary:** Dedicated client-side GIF converter for MP4, MOV, and WebM clips with boomerang/reverse playback, palette dithering, optional captions, and live MB optimization.
- **Purpose:** Convert video clips into sharp, compact looping or boomerang GIFs in the browser without uploading files.
- **Scope:** Standalone `/gif-maker` entry on Tools Hub (`TOOLS_CONFIG`, `TOOL_REGISTRY`, `GIF_MAKER_MANIFEST`, bespoke `GifMakerIconComponent`) with its own animated rotating landing page and dedicated editor controls.
- **Entry Point / URL:** `https://tools.acklet.com/gif-maker` (`http://tools.localhost:4200/gif-maker`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `gif-maker`
  - `surface:` `tools` (`client/apps/tool-video-trimmer/`) + `shared` registration
  - `execution_mode:` `browser`
  - `code_roots:` `client/apps/tool-video-trimmer/`, `client/packages/tool-registry/src/manifests/gif-maker.manifest.ts`
- **Features & Architecture:**
  - Animated `<ts-rotating-heading>` & cycling 3×2 `<ts-chip-grid>` GIF presets (`MP4 → GIF (under 2 MB)`, `Boomerang`, `X / 5 MB`, `Discord 8 MB`, `Email 1 MB`, `1:1 sticker`, `Reverse`, `1.5× speed`, `Play once`).
  - Playback direction (`Forward`, `Reverse`, `Boomerang` concat/reverse filtergraph), speed multiplier (`0.5×–2×`), aspect crops (`Original`, `1:1`, `16:9`, `4:5`) + interactive drag-to-crop rectangle with ratio snapping, loop count (`∞`, `1`, `2`, `3`, `custom` `1–20`), frame drop (`Every 1st/2nd/3rd`), `Export as MP4` toggle with dual live GIF & MP4 estimates, palette dithering (`Sharp UI` Sierra, `Balanced` Bayer-3, `Compact` Bayer-4 128-color), canvas-rendered PNG caption overlay with position (`Top`/`Center`/`Bottom`) & size (`Small`/`Medium`/`Large`), Before vs. After optimization byte & `% saved` comparison, 20-step Undo/Redo, `?` shortcuts modal, session recent files, job cancel, and `ToolEventService` events.

## 3. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-25 | Added GIF Maker container toggle (`MP4`), loop count (`∞`/`1`/`2`/`3`/`1–20`), frame drop, drag-to-crop, caption position/size, before/after comparison, and shared shortcuts/recent/cancel/events | Step 3–5 enhancements sharing `tool-video-trimmer` & `@acklet/tool-shell` | `client/apps/tool-video-trimmer/**`, `client/packages/tool-shell/src/{index.ts,services/tool-event.service*}`, `docs/**` | Revert `2026-12-25` edits across GIF settings, preview cropper, and `tool-event.service.ts` |
| 2026-12-24 | Split `gif-maker` into a dedicated Tools Hub tool with animated landing page and boomerang/dither/caption controls | User request to separate Video Editor & GIF Maker and add standout capabilities | `client/packages/{shared,tool-registry,tool-shell}/**`, `client/apps/tool-video-trimmer/**`, `client/src/**`, `Caddyfile`, `docs/**` | Merge `gif-maker` back into `video-trimmer` manifest/aliases and delete `gif-maker.manifest.ts` & `gif-maker-icon.component.ts` |
