---
title: "Audio Tools (Audio Trimmer & Audio Converter)"
type: feature
status: done
created: 2026-10-01
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[03-modules/audio-shared-lib]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/design-system]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[07-operations/verification-guide]]"
depends_on:
  - "[[03-modules/audio-shared-lib]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags:
  - feature
  - audio
  - browser-only
  - ffmpeg-wasm
---

# Audio Tools (Audio Trimmer & Audio Converter)

Part of [[00-index/features-moc]]. Shared audio processing architecture is documented in [[03-modules/audio-shared-lib]] and same-origin routing rationale in [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].

## 1. Basic Information
- **Summary:** Browser-based audio trimming and format conversion suite (`Audio Trimmer` and `Audio Converter`) powered by WebAssembly FFmpeg with zero-reload in-memory handoffs between both tools.
- **Purpose:** Lets creators, podcasters, and mobile users trim clips, create 30s iPhone `.m4r` ringtones, normalize loudness, and convert across 9 audio formats without uploading audio files to a server.
- **Scope:**
  - **In scope:** Client-side trimming, fading, silence trimming, loudness normalization, channel downmixing, metadata toggling, and single/batch conversion (`mp3`, `ogg`, `opus`, `m4a`, `m4r`, `wav`, `flac`, `aiff`, `alac`) up to 100 MB per file (20 files in batch converter).
  - **Out of scope:** Server-side transcoding, multi-track DAW mixing, and cross-origin subdomain isolation (intentionally same-origin per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]).
- **Entry Point / URL:**
  - Canonical `TOOL_REGISTRY` slugs: `audio-trimmer` (alias `trim-audio`) and `audio-converter`
  - Same-origin portal routes (no standalone subdomain): `/audio-trimmer`, `/audio-converter`, and `/tools/audio-trimmer/**`, `/tools/audio-converter/**`

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `audio-trimmer`, `audio-converter`
  - `surface:` `tools`
  - `execution_mode:` `browser`
  - `code_roots:`
    - [tool-audio-trimmer](../../../client/apps/tool-audio-trimmer/src/routes.ts)
    - [tool-audio-converter](../../../client/apps/tool-audio-converter/src/routes.ts)
    - [audio shared library](../../../client/packages/audio/src/index.ts)
    - [audio-trimmer.manifest.ts](../../../client/packages/tool-registry/src/manifests/audio-trimmer.manifest.ts)
    - [audio-converter.manifest.ts](../../../client/packages/tool-registry/src/manifests/audio-converter.manifest.ts)
- **Unified Single-Origin Routing ([[03-modules/subdomain-routing]]):**
  - **Audio Trimmer** and **Audio Converter** share one in-memory audio pipeline (`@acklet/audio` under `client/packages/audio/`) and mount under unified Angular routers (`audioSuiteRoutes` in [routes.ts](../../../client/apps/tool-audio-trimmer/src/routes.ts) and `audioConverterRoutes` in [routes.ts](../../../client/apps/tool-audio-converter/src/routes.ts)) on the portal origin (`/audio-trimmer/*` and `/audio-converter/*`). Active shell manifest & page title resolve from the URL path first (falling back to hostname only at `/`).
  - Both landing routes (`/audio-trimmer`, `/audio-converter`) render `<ts-tool-hero>` (matching Image Compressor / File Converter) with rotating changeable headlines, changeable preset option chips, and direct drag-and-drop / file picker launch straight into the loaded `/input` workspace (any empty `/input` visit, Reset, or Start over returns to the landing hero — no intermediate dropzone screen or extra option cards).
  - Because both route trees share `AudioFileStoreService` in RAM, **Open in Converter** and **Open in Trimmer** transfer the processed `File` directly in memory without reloading the page or writing file bytes to `localStorage`.
  - Both `getToolUrl()` ([subdomain.util.ts](../../../client/packages/shared/src/subdomain.util.ts)) and `buildToolSubdomainUrl()` ([core subdomain util](../../../client/src/app/core/utils/subdomain.util.ts)) resolve `audio-trimmer`, `trim-audio`, and `audio-converter` to same-origin path URLs, and neither manifest assigns a standalone `subdomain`.
- **Architecture & Shared `@acklet/audio` Module ([[03-modules/audio-shared-lib]]):**
  - `audio-formats.ts` — Verified format registry (`mp3`, `ogg`, `opus`, `m4a`, `m4r` for iPhone ringtone, `wav`, `flac`, `aiff`, `alac`), quality presets (`128 / 192 / 320 kbps` lossy; `16 / 24-bit` and `44.1 / 48 kHz` lossless), `AUDIO_LIMITS` (`100 MB`, `20` batch files), and `estimateOutputFileSizeBytes()`.
  - `audio-ffmpeg.service.ts` — Lazy client-side `@ffmpeg/ffmpeg` + `@ffmpeg/core@0.12.10` (single-thread core) wrapper loading `/assets/ffmpeg/worker.js`, `ffmpeg-core.js`, and `ffmpeg-core.wasm` with explicit `classWorkerURL`, pre-flight `HEAD` checks, 25s load timeout, `WORKERFS` input streaming when supported, `-af` filter chain builder (`silenceremove`, `loudnorm`, `volume`, `afade`), channel count (`-ac 1` / `-ac 2`), metadata preservation (`-map_metadata 0` / `-map_metadata -1`), and zero-reencode full-file passthrough detection (`canPassthroughFullFile()`).
  - `audio-file-store.service.ts` — Shared in-memory store (`currentFile`, `decodedBuffer`, `handoffFile`, session-only format/quality defaults).
  - `audio-time.util.ts` & `audio-zero-crossing.util.ts` — `mm:ss.ms` formatting/parsing, range clamping, 30s ringtone capping, undo/redo trim history, filename builders (`_trimmed`, `_full`, `_converted`), and mono zero-crossing snap within ±20 ms.
  - `audio-validation.service.ts` — Extension, MIME, 0-byte, and `100 MB` file validation plus HTML5 `<audio>` duration probing.
  - Shared UI components — `AudioLandingCardsComponent`, `AudioFormatSelectorComponent`, and `AudioOutputViewComponent`.
  - User-visible copy lives in [audio-trimmer.content.ts](../../../client/apps/tool-audio-trimmer/src/config/audio-trimmer.content.ts) and [audio-converter.content.ts](../../../client/apps/tool-audio-converter/src/config/audio-converter.content.ts).
- **Dependencies, Asset Serving & Licensing:**
  - Single-thread `@ffmpeg/ffmpeg` + `@ffmpeg/core@0.12.10` (LGPL/MIT core JS wrapper; see [[07-operations/third-party-notices-and-licenses]]).
  - [angular.json](../../../client/angular.json) copies `ffmpeg-core.*` from `node_modules/@ffmpeg/core/dist/esm` and `{worker,const,errors}.js` from `node_modules/@ffmpeg/ffmpeg/dist/esm` into `/assets/ffmpeg/` for `acklet-portal`, `tool-audio-trimmer`, and `tool-audio-converter`.
  - Single-thread core is used intentionally so standard pages without `COOP`/`COEP` headers work without `SharedArrayBuffer`.
  - Explicit `classWorkerURL: "/assets/ffmpeg/worker.js"` prevents Angular Vite dev-server relative worker resolution hangs.
- **Design System, Accessibility & Responsive Constraints:**
  - Built inside [[03-modules/tool-shell-and-registry]] (`<ts-shell>`) using semantic dual-theme tokens from [[03-modules/design-system]] and Acklet Blue (`#2563EB` / `#3B82F6`) per [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].
  - Responsive layouts adapt across mobile/tablet/desktop per [[03-modules/responsive-design-system]].
- **Security, Privacy, Limitations & Verification:**
  - 100% client-side execution; zero audio bytes leave the browser.
  - Maximum file size capped at `100 MB` per file (up to `20` files in Converter batch mode) for WebAssembly memory safety.
  - Exotic containers or corrupted streams fail gracefully with user-visible error messages; long lossless conversions run single-threaded in WASM.
  - Object URLs and FFmpeg worker buffers are explicitly released on download, navigation away, or **Start over**.
  - Verification: run `node scripts/verify.mjs -A` / `-B` and `cd client && npx vitest run packages/audio` per [[07-operations/verification-guide]]. See [QA_REPORT.md](QA_REPORT.md) for the full QA matrix, bug log, and cross-browser verification report.

## 3. Goals
- Deliver zero-upload, privacy-first audio trimming and conversion directly in the browser.
- Maintain instant zero-reload RAM handoffs between Audio Trimmer and Audio Converter.
- Keep WASM worker initialization deterministic across Angular dev and production builds without requiring COOP/COEP headers.

## 4. What We Have Done
- `2026-10-15` — Unified `audio-trimmer` and `audio-converter` onto same-origin portal routing (`audioSuiteRoutes`) sharing `@acklet/audio` (`AudioFileStoreService`) per [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
- `2026-10-18` — Added `WORKERFS` input streaming, `-af` filter chains (`silenceremove`, `loudnorm`, `volume`, `afade`), zero-crossing trim snapping (±20 ms), and full-file passthrough optimization in `AudioFfmpegService`.
- `2026-12-09` — Migrated documentation to `02-features/audio-tools/README.md` under Master Template with Obsidian wikilinks.
- `2026-12-09` — Hardened Audio Trimmer & Converter QA fixes (`BUG-001`..`BUG-027`): `loudnorm,aresample=48000` sample-rate clamp for lossy normalization, WASM worker auto-recycle (20 jobs) & OOB retry, user-initiated Cancel button, `trimSilence` empty-output PCM guard + output duration measurement, batch queue Move Up/Down reordering, accurate VBR/mono/lossless size estimation + mono cap notes, same-format lossy quality warning, `resetSessionSettings()`, dismissible deep-link notices, Trimmer `handleProgress` recursion & focus/error-dedup fixes, `.m4r` upload + AIFF ID3v2 tags + leading-dot filename sanitization, 44px mobile touch targets, and manifest copy updates.

## 5. What Remains
- Expand unit/E2E waveform and multi-file batch conversion regression coverage in `tests/run_e2e.py`.
- Confirm whether `audio-trimmer` / `audio-converter` standalone Angular build configs need dedicated CI targets alongside the portal-hosted Audio Suite.

## 6. What We Need To Do
- Add targeted Vitest specs for `AudioFfmpegService.canPassthroughFullFile()` and ringtone 30s clamping edge cases.
- Verify `/assets/ffmpeg/` asset bundling across production builds during `node scripts/verify.mjs -B`.

## 7. What Can We Enhance
- Add keyboard-accessible trim handle nudging (`ArrowLeft`/`ArrowRight` ±10 ms) on the waveform scrubber.
- Expose estimated output file size live while adjusting bitrate/sample-rate presets.

## 8. Future Plans
- Evaluate optional multi-threaded `@ffmpeg/core-mt` opt-in behind isolated `COOP`/`COEP` headers if large >100 MB lossless workflows become a priority.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Implemented QA fix suite across `@acklet/audio`, `tool-audio-trimmer`, `tool-audio-converter`, and `@acklet/tool-registry` (recursion fix in `handleProgress`, `loudnorm,aresample` clamp, worker recycle/OOB retry, job Cancel, `trimSilence` empty-PCM check & duration, zero-crossing edge snap, estimator & mono cap hints, `resetSessionSettings()`, same-lossy warning, batch reorder, deep-link notices, error/focus fixes, `.m4r` upload, AIFF `-write_id3v2 1`, filename dot trim, 44px touch targets, manifests) | Resolve QA findings `BUG-001`..`BUG-027` | `client/packages/audio/src/**`, `client/apps/tool-audio-trimmer/src/**`, `client/apps/tool-audio-converter/src/**`, `client/packages/tool-registry/src/manifests/audio-*.manifest.ts` | `git checkout -- client/packages/audio client/apps/tool-audio-trimmer client/apps/tool-audio-converter client/packages/tool-registry/src/manifests/audio-converter.manifest.ts client/packages/tool-registry/src/manifests/audio-trimmer.manifest.ts` |
| 2026-12-09 | Fixed `AudioTrimmerInputComponent.ngOnDestroy()` wiping `exportResult` before `/output` mounts, added drag-to-select anywhere across the waveform with blue playback lines over a clean white waveform stage (light) / subtle translucent dark surface (dark) and distinct Acklet Blue selection/handle styling, added auto-formatting (`mm:ss.ms` without typing `:` or `.`) + live validation on Start/End inputs, and guarded `silenceremove` on sub-0.15s clips | Enable mid-track waveform selection, live Start/End input trimming & validation, clean white stage + blue played waveform lines, and working `/output` navigation after `Trim & Export` | `client/packages/audio/src/audio-time.util.ts`, `client/packages/audio/src/audio-ffmpeg.service.ts`, `client/apps/tool-audio-trimmer/src/**` | `git checkout -- client/packages/audio/src/audio-time.util.ts client/packages/audio/src/audio-ffmpeg.service.ts client/apps/tool-audio-trimmer` |
| 2026-12-09 | Added pure-TS AIFF (`COMM`/`SSND` + instant WAV preview) and MP4/ALAC (`moov`/`mvhd`) duration fallback parsing in `AudioValidationService`, added animated per-track `<acklet-audio-player>` inside every batch queue row (pausing siblings automatically), pinned the batch `Convert All` footer to stay visible without scrolling, and switched `Convert to` dropdowns to viewport-aware fixed positioning so the bottom card opens cleanly upward | Fix AIFF upload decode failure, support per-track batch playback, prevent Convert CTA off-screen overflow, and prevent bottom dropdown clipping | `client/packages/audio/*`, `client/apps/tool-audio-*` | `git checkout -- client/packages/audio client/apps/tool-audio-converter client/apps/tool-audio-trimmer` |
| 2026-12-09 | Added duplicate file rejection via `getFileFingerprint()` in Converter single/batch/replace flows, plus `"Apply to all"` and `"CONVERT EACH FILE"` per-track customization (target format dropdown, bitrate / bit-depth / sample rate, mono/stereo, metadata toggle) matching `tool-file-converter` | Reject duplicate audio uploads and allow independent per-file customization across multi-file batches | `client/apps/tool-audio-converter/**` | `git checkout -- client/apps/tool-audio-converter` |
| 2026-12-09 | Added animated canvas waving audio player (`AckletAudioPlayerComponent`) with speed/loop/volume menu, universal WAV preview generation for AIFF/ALAC/24-bit outputs, `libvorbis` mono bitrate cap (`<= 240k`) fix, output file renaming, output settings badges, `Convert again` / `Trim again`, and removed `~` prefixes & post-download badges | Fix MP3->OGG mono 320k & AIFF/ALAC playback bugs and upgrade player/output UX | `client/packages/audio/*`, `client/apps/tool-audio-*` | `git checkout -- client/packages/audio client/apps/tool-audio-converter client/apps/tool-audio-trimmer` |
| 2026-12-09 | Switched Opus encoding to FFmpeg native `opus -strict -2` + `-map 0:a:0` with WASM failure auto-recovery, added `"Keep original bitrate"` for same-format lossy conversions, added per-row Replace icon in batch queue, and updated batch output rows with format badge, compact bottom size text, and right-aligned download button | Fix MP3->Opus WASM OOB crash & poisoned worker state, avoid same-format upsizing, and complete batch UX | `client/packages/audio/*`, `client/apps/tool-audio-*` | `git checkout -- client/packages/audio client/apps/tool-audio-converter client/apps/tool-audio-trimmer` |
| 2026-12-09 | Restored `<ts-tool-hero>` cycling headlines & preset chips for Audio Trimmer/Converter landing, removed empty `/input` dropzone screen, and prioritized path over hostname in shell manifest sync | Align UX with Image Compressor/Converter and fix shell badge mismatch on path navigation | `client/apps/tool-audio-*/src/**`, `client/packages/audio/src/**`, `client/src/main.ts` | `git checkout -- client/apps/tool-audio-trimmer client/apps/tool-audio-converter client/src/main.ts` |
| 2026-12-09 | Migrated to `02-features/audio-tools/README.md` with Master Template, 9-key frontmatter, and Obsidian wikilinks | Docs vault restructuring (Stage B) | `docs/02-features/audio-tools/README.md` | `git checkout -- docs/02-features/audio-tools/README.md` |
| 2026-10-15 | Unified single-origin routing and `@acklet/audio` RAM handoff | Avoid cross-origin reload loss (`ADR-001`) | `client/packages/audio/*`, `client/apps/tool-audio-*` | Revert routing in `subdomain.util.ts` and `routes.ts` |
