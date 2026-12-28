---
title: "Audio Shared Library (@acklet/audio)"
type: module
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "Acklet Audio Tools Team"
related:
  - "[[00-index/modules-moc]]"
  - "[[02-features/audio-tools/README]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
depends_on:
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
tags: [module, audio, ffmpeg, wasm, wavesurfer, shared-package, browser-only]
---

# Audio Shared Library (@acklet/audio)

## 1. Basic Information
- **Summary:** Shared Angular/TypeScript audio processing library (`@acklet/audio`) providing client-side FFmpeg WASM transcoding, validation, zero-crossing detection, format definitions, in-memory file handoff, and shared audio UI components for Audio Trimmer and Audio Converter.
- **Purpose:** Powers both audio tools on a single same-origin Angular suite so users can trim audio and immediately hand off the raw `File`/`AudioBuffer` to convert formats without server uploads or cross-origin storage.
- **Scope:** Covers `client/packages/audio/src/` services, utilities, format registries, styles, and reusable UI components consumed by `tool-audio-trimmer` and `tool-audio-converter`.
- **Entry Point / URL:** Workspace alias `@acklet/audio` -> [index.ts](../../client/packages/audio/src/index.ts); served under same-origin `/audio-trimmer` and `/audio-converter` routes; indexed via [[00-index/modules-moc]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `audio-shared-lib`
  - `surface:` `tools` / `shared`
  - `execution_mode:` `browser`
  - `code_roots:` `client/packages/audio/src/`, `client/apps/tool-audio-trimmer/`, `client/apps/tool-audio-converter/`
- **Architecture & Component Map:**
  - **Processing & Storage Services:**
    - [audio-ffmpeg.service.ts](../../client/packages/audio/src/audio-ffmpeg.service.ts) (`AudioFfmpegService`): Lazy-loads `@ffmpeg/ffmpeg` (`^0.12.15`) + `@ffmpeg/core` (`^0.12.10`) with a 25s load timeout (`FFMPEG_LOAD_TIMEOUT_MS`), executes trim (`startSec`/`endSec`), effects (`fadeIn`, `fadeOut`, `normalizeVolume`, `gainDb`, `trimSilence`), channel mode (`stereo`/`mono`), and metadata flags.
    - [audio-file-store.service.ts](../../client/packages/audio/src/audio-file-store.service.ts) (`AudioFileStoreService`): Root-provided in-memory signal store (`currentFile`, `decodedBuffer`, `handoffFile`, session quality signals). Explicitly never writes audio bytes to `localStorage`.
    - `AudioValidationService`: Validates audio extensions, MIME types, sizes, and media integrity before decoding.
  - **Utilities & Formats:**
    - [audio-formats.ts](../../client/packages/audio/src/audio-formats.ts): Defines 9 output formats (`mp3`, `ogg`, `opus`, `m4a`, `m4r`, `wav`, `flac`, `aiff`, `alac`), lossy bitrates (`128`, `192`, `320` kbps), lossless bit depths (`16`, `24` bit) & sample rates (`44100`, `48000` Hz), and ringtone platform presets (`android`, `iphone`).
    - `audio-time.util.ts` (`buildAudioOutputFilename`), `audio-zero-crossing.util.ts` (`decodeAudioBuffer`, zero-crossing snap helpers), `audio-routing.util.ts` (same-origin navigation helpers).
  - **Shared UI & Styles:**
    - `AudioFormatSelectorComponent`, `AudioLandingCardsComponent`, `AudioOutputViewComponent`, and `audio-workspace.styles.ts`.
  - **Same-Origin Routing Dependency:** Built on [[03-modules/tool-shell-and-registry]], [[03-modules/subdomain-routing]], and [[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]].
- **Interfaces, APIs & Data Model:**
  - `AudioProcessRequest`: `{ file, inputExtension, outputFormat, bitrateKbps, bitDepth, sampleRateHz, filenameSuffix ('_trimmed' | '_full' | '_converted'), trim?, effects?, channelMode?, keepMetadata? }`.
  - `AudioProcessResult`: `{ blob, filename, format, formatLabel, extension, sizeBytes, durationSec }`.
- **Dependencies & Licensing:**
  - `@ffmpeg/ffmpeg ^0.12.15`, `@ffmpeg/core ^0.12.10`, `@ffmpeg/util ^0.12.2`, `wavesurfer.js ^8.1.1`.
- **Design System, Accessibility & Responsive Constraints:**
  - Uses `@acklet/tool-shell` semantic tokens and Acklet Blue styling; yields to UI via `requestAnimationFrame` (`yieldToUi()`) during heavy audio operations.
- **Security, Privacy & Performance:**
  - 100% browser-side WebAssembly + Web Audio API processing; zero file upload or server egress.
  - Unit tested via `client/packages/audio/src/audio.spec.ts` (`vitest`).

## 3. Goals
- Share all FFmpeg WASM loading, codec parameter mapping, validation, and in-memory handoff logic cleanly between Audio Trimmer and Audio Converter.
- Keep audio files strictly in volatile memory on a single origin for zero-latency tool switching.

## 4. What We Have Done
- `2026-11-10` — Built `@acklet/audio` package with 9 output formats, FFmpeg WASM service, zero-crossing decoder, and shared UI components.
- `2026-11-10` — Connected same-origin Audio Suite bootstrapping in `client/src/main.ts` and `AudioFileStoreService.setHandoffFile()`.
- `2026-12-09` — Created module doc in Phase 2 vault.
- `2026-12-09` — Added `cancelCurrentJob()` / `AudioJobCancelledError`, 20-job WASM worker recycle & OOB retry, `loudnorm,aresample` clamping, `trimSilence` PCM verification & duration measurement, AIFF `-write_id3v2 1`, updated `canPassthroughFullFile()` & `estimateOutputFileSizeBytes()`, `resetSessionSettings()` / `deepLinkNotice`, `.m4r` upload support, and 44px touch targets.

## 5. What Remains
- Expand unit test coverage in `audio.spec.ts` for all 9 output codec flag combinations and ringtone (`m4r`) duration limits.

## 6. What We Need To Do
- Document FFmpeg core WASM asset caching headers and offline/slow-network timeout recovery UX in [[02-features/audio-tools/README]].

## 7. What Can We Enhance
- Offload `decodeAudioBuffer` peak extraction to a dedicated Web Worker for multi-hour audio files.

## 8. Future Plans
- Reuse `@acklet/audio` primitives if future audio tools (e.g., Volume Booster, Audio Joiner) join the same-origin Audio Suite.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Updated `@acklet/audio` services, utilities, and shared UI styles for QA fixes (`BUG-001`..`BUG-027`) | Fix FFmpeg WASM stability, normalization, size estimation, validation, passthrough, cancellation, and mobile targets | `client/packages/audio/src/**` | `git checkout -- client/packages/audio` |
| 2026-12-09 | Created module doc for `@acklet/audio` shared library | Phase 2 vault creation & codebase mapping | `docs/03-modules/audio-shared-lib.md` | Delete `docs/03-modules/audio-shared-lib.md` |
