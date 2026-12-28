---
title: "GIF Maker"
type: feature
status: done
created: 2026-12-24
last_updated: 2026-12-28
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
- **Summary:** Dedicated client-side GIF Maker (`ffmpeg.wasm` single-threaded) for MP4, MOV, and WebM clips with an interactive Icon Rail studio (Text, Stickers, Filters, Crop, Layers), automatic quality tuning, Normal/Reverse loop control, and optional post-export MP4 conversion.
- **Purpose:** Convert video clips into sharp, compact looping or boomerang GIFs in the browser without uploading files.
- **Scope:** Standalone `/gif-maker` entry on Tools Hub (`TOOLS_CONFIG`, `TOOL_REGISTRY`, `GIF_MAKER_MANIFEST`, bespoke `GifMakerIconComponent`) with its own animated rotating landing page and dedicated editor controls.
- **Entry Point / URL:** `https://tools.acklet.com/gif-maker` (`http://tools.localhost:4200/gif-maker`)

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `gif-maker`
  - `surface:` `tools` (`client/apps/tool-video-trimmer/`) + `shared` registration
  - `execution_mode:` `browser`
  - `code_roots:` `client/apps/tool-video-trimmer/`, `client/packages/tool-registry/src/manifests/gif-maker.manifest.ts`, `server/acklet/src/main/java/com/code/acklet/tool/tools/gifmaker/`
- **Features & Architecture:**
  - Animated `<ts-rotating-heading>` & cycling 3×2 `<ts-chip-grid>` GIF presets (`MP4 → GIF (under 2 MB)`, `MP4 → GIF (Reverse)`, `X / 5 MB`, `Discord`, `Email 1 MB`, `1:1 sticker`).
  - Preview-edge Icon Rail (`type` Text, `face-slightly-smiling-plus` Stickers, `blend` Filters, `wand-2` Vibe, `repeat` Loop, `crop` Crop, `layers` Layers) hugs its 7 compact buttons cleanly (`align-self: flex-start; height: fit-content;`) with zero extra vertical tail, and opens its single active panel inside the fixed-height right sidebar (`vt-controls-card`, constant height across panel switches).
  - Transport bar right of `Save frame` includes Undo/Redo buttons (`undo`, `redo` Lucide icons), keeping loop playback continuous (`(ended)` + rAF wrap check) so applying filters or clicking reaction presets never stalls playback.
  - Text panel includes Reaction Presets (`Mood`, `Vibe check`, `POV`, `Me when`, `Unhinged`) that add styled/animated captions only (without auto-spawning stickers), inline caption editing, Text Animations (`None`, `Fade in`, `Bounce`, `Typewriter`, `Shake`) rendered via animated preview + PNG frame sequence in FFmpeg, and an anchored Style popover (`Font size`, `Colour` with multicolor spectrum picker, `Font`, `Alignment`, `Background` toggle) using `createAnimatedDisclosure`.
  - **GIPHY Default + Bundled Offline Stickers (`Bundled` | `GIFs` | `Stickers`):**
    - Opening **Stickers** defaults directly to trending **GIFs** (no modal blocker), with search & `Trending` / `Favorites` badges inline inside the header search bar, fixed bottom-right `"Powered by GIPHY"` badge, `300 ms` debounced search, in-memory `Favorites`, lazy loading with spinners, and `offset` infinite scroll.
    - Offline fallback: 20 static animated Noto Emoji Animation GIF stickers under `client/public/assets/stickers/noto/` (Apache 2.0 `LICENSE` & `ATTRIBUTION.md`), working with network disabled under the **Bundled** tab.
    - Spring Boot backend proxy (`/api/giphy/trending`, `/api/giphy/search`, `/api/giphy/stickers/trending`, `/api/giphy/stickers/search`, `/api/giphy/media/{id}`): reads mandatory `GIPHY_API_KEY` from environment (`giphy.api-key=${GIPHY_API_KEY}` with startup fail-fast validation), enforces `rating=g`, validates query (`<= 60`), `limit` (`<= 30`), and `offset` (`<= 4999`), caches normalized responses in memory (`5 min` TTL), enforces per-IP rate limits (`429`), and streams media assets with SSRF protection and zero API key or query logging.
    - Browser decodes GIPHY animated assets via WebCodecs `ImageDecoder` (`gif-frame-decoder.ts`), renders timed frames onto the preview canvas, and exports sequences frame-by-frame cleanly via FFmpeg `-stream_loop -1 -framerate` + `enable='between(t,start,end)'`.
  - Single-select Filters (`No filter`, `Black & White`, `Rainbow`, `Rumble`, `VHS` motion scanlines/grain/wobbling RGB fringe, `Groovy` subpixel bilinear periodic wave with single-blit preview and edge-trimmed FFmpeg crop) & Vibes (`No vibe`, `Glitch`, `Neon` via `edgedetect` + screen blend, `Dreamy blur` via `gblur` + screen blend, `Retro` via sepia `colorchannelmixer` + grain + `vignette`) each have `0–100%` intensity, loop-period snapping (`resolveLoopPeriod`) so motion effects wrap seamlessly at clip duration, and unified preview/export canvas+FFmpeg rendering (`drawCanvasFxStage` / `buildFfmpegEffectsGraph`).
  - Stickers/GIFs picker grid wraps rows inside a dedicated `.vt-sticker-scroll-wrap` container so infinite scroll keeps every tile crisp `1:1` square without squishing rows.
  - Inline filename rename on Editor and Result shows only the editable base name while keeping `.extension` constant beside the input; Result **Copy** writes actual media (`web video/mp4` or `web image/gif` + `image/png`) without `text/plain` filename fallback.
  - **Image Upload & Unified Panels (`smile` GIF & Emoji, `pen-tool` Annotate, `list-video` Sequence):** Supports PNG/JPG/WebP uploads (opening `Text` panel by default while preserving existing panel state for videos), shared **Annotate** panel (`pen-tool`) with non-blocking `"Long clips take longer to render with annotations."` warning when duration `> 10s`, offline bundled Noto emoji + GIPHY **Emoji** / **GIFs** / **Stickers** tabs with search consent gate, and **Sequence** multi-clip ordering/playback (`"Next clip"` pill), per-clip trim maintenance, and unified single-GIF export.
  - Output screen displays GIF preview, Before/After byte comparison, dimensions, duration, loop type, **Download GIF** primary action, secondary **Export as MP4** action (shown only after GIF creation), **Edit again** (preserving layers/crop/filters in memory), and **Start over** (removed redundant Auto settings summary bar).

## 3. Change History

| 2026-12-28 | Added overlay placement timing popup (`.vt-timing-dialog`) for captions, reaction presets, stickers, GIFs, and emoji (`Entire video` across all clips, `This clip only`, or validated `Specific time range` with `"Use playhead"`) | User request: prompt for entire video vs specific time range when applying any GIF/sticker/overlay | `client/apps/tool-video-trimmer/src/{pages/video-trimmer.component.ts,services/video-trimmer-state.service.ts,services/video-trimmer-state.service.spec.ts}`, `docs/**` | Revert `pendingLayerPlacement`, `onRequestAddLayer`, `addGifLayerToAllClips`, and `buildReactionPresetLayer` |
| 2026-12-28 | Enabled multi-video/mixed-image input across file picker (`multiple`), drag-drop (`maxFiles=20`), paste, and cloud pickers; pre-probed hero Clip 1 metadata before appending remaining clips and opened `Sequence` panel | User request: allow selecting multiple videos as input in both GIF Maker and Video Editor | `client/apps/tool-video-trimmer/src/pages/video-trimmer.component.ts`, `docs/**` | Revert `multiple`, `maxFiles=20`, cloud `multiple: true`, and hero multi-file pre-probe in `video-trimmer.component.ts` |
| 2026-12-28 | Removed tab close (`×`) buttons (defaulting GIF panel to `filters`), removed Annotate collapse & duplicate info icon, added multi-clip single-row scrollable timeline channel with ruler timestamps, `Split` (`S`), `Revert` (`J`/`Shift+←`), `Play`, `Forward` (`L`/`Shift+→`), and hover preview | Shared `tool-video-trimmer` tab, Annotate, and multi-clip timeline channel enhancements | `client/apps/tool-video-trimmer/**`, `client/packages/tool-shell/src/components/icon/ts-icon-map.ts`, `docs/**` | Revert `2026-12-28` multi-clip timeline & tab-close removals |
| 2026-12-28 | Removed **Start animation** control from Text/Stickers/Trim panels, aligned `.vt-preview-card` and `.vt-controls-card` heights on shorter desktop viewports, and preserved per-clip trims across Sequence clip switches/adds | User feedback: keep equal column heights, remove Start animation, and maintain clips when adding/switching | `client/apps/tool-video-trimmer/**`, `docs/**` | Restore `StartAnimationControlComponent` usages and `@media (max-height: 760px)` fixed `560px` rule |
| 2026-12-28 | Added PNG/JPG/WebP upload support (opening `Text` panel on images), shared GIPHY **Emoji** search tab + consent prompt + offline Bundled Noto emoji, shared **Annotator** (`pen-tool`) inside GIF Maker with `>10s` non-blocking warning, and **Multi-clip Sequence** (`list-video`, `film`+`plus`, `"Next clip"` indicator, single-GIF export) | Unified Video Editor & GIF Maker feature enhancement prompt | `client/apps/tool-video-trimmer/**`, `client/packages/tool-shell/src/components/icon/ts-icon-map.ts`, `docs/**` | Revert `2026-12-28` edits across `components/sequence-panel*` and `tool-video-trimmer` studio files |

| 2026-12-28 | Wrapped Bundled/GIPHY sticker grids inside `.vt-sticker-scroll-wrap` to prevent row squishing on scroll, removed Output `Auto settings` summary bar, kept `.extension` constant outside rename inputs across Editor & Result, and removed `text/plain` filename fallback from Result **Copy** (writing media `web <mime>` and GIF `image/png` directly) | User scroll glitch, summary removal, constant-extension rename & media-only Copy fixes | `client/apps/tool-video-trimmer/**`, `docs/**` | Revert `2026-12-28` scroll-wrapper, rename input, Result bar, and clipboard edits in `gif-studio-panel.component.ts`, `video-trimmer.component.ts`, and `video-trimmer.content.ts` |
| 2026-12-28 | Added Spring Boot GIPHY backend proxy (`/api/giphy/**`, `GIPHY_API_KEY` env validation, `rating=g`, 5-min in-memory cache, per-IP rate limiting, `/api/giphy/media/{id}` streaming) and Angular `GIFs`/`Stickers` tabs with session consent dialog, 300ms debounced search, in-memory Favorites, infinite scroll, and `ImageDecoder` frame preview/export | User GIPHY provider prompt | `server/acklet/**`, `client/apps/tool-video-trimmer/**`, `.env.example`, `infra/.env.prod.example`, `docs/**` | Revert `2026-12-28` edits across `gifmaker/` backend package, `SecurityConfig.java`, `application.yaml`, `giphy.service.ts`, `gif-frame-decoder.ts`, and `gif-studio-panel.component.ts` |
| 2026-12-26 | Refined GIF Maker studio: moved panels below timeline, removed loop thumbnail, added continuous Normal/Reverse/Play-once main preview looping, Text Style popover, bundled Apache 2.0 Noto Emoji animated stickers (`assets/stickers/noto/`), and verified FFmpeg filter chains (`hue`, sine `crop`, `geq`, `rgbashift`/`noise`/`drawgrid`) | User GIF Maker refinement prompt | `client/apps/tool-video-trimmer/**`, `client/public/assets/stickers/noto/**`, `client/packages/tool-shell/src/components/icon/ts-icon-map.ts`, `docs/**` | Revert `2026-12-26` edits across `gif-settings.component.ts`, `gif-studio-panel.component.ts`, `gif-studio.ts`, `video-player.component.ts`, `video-ffmpeg.service.ts`, `video-trimmer.component.ts`, and delete `client/public/assets/stickers/noto/` |
| 2026-12-25 | Added GIF Maker container toggle (`MP4`), loop count (`∞`/`1`/`2`/`3`/`1–20`), frame drop, drag-to-crop, caption position/size, before/after comparison, and shared shortcuts/recent/cancel/events | Step 3–5 enhancements sharing `tool-video-trimmer` & `@acklet/tool-shell` | `client/apps/tool-video-trimmer/**`, `client/packages/tool-shell/src/{index.ts,services/tool-event.service*}`, `docs/**` | Revert `2026-12-25` edits across GIF settings, preview cropper, and `tool-event.service.ts` |
| 2026-12-24 | Split `gif-maker` into a dedicated Tools Hub tool with animated landing page and boomerang/dither/caption controls | User request to separate Video Editor & GIF Maker and add standout capabilities | `client/packages/{shared,tool-registry,tool-shell}/**`, `client/apps/tool-video-trimmer/**`, `client/src/**`, `Caddyfile`, `docs/**` | Merge `gif-maker` back into `video-trimmer` manifest/aliases and delete `gif-maker.manifest.ts` & `gif-maker-icon.component.ts` |
