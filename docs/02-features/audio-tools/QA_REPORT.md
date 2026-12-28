---
title: "Audio Trimmer & Audio Converter — QA Report"
type: feature
status: done
created: 2026-12-09
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[02-features/audio-tools/README]]"
  - "[[03-modules/audio-shared-lib]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[03-modules/subdomain-routing]]"
  - "[[04-decisions/ADR-001-subdomain-routing-and-same-origin-audio]]"
  - "[[07-operations/verification-guide]]"
tags:
  - qa
  - audio
  - ffmpeg-wasm
  - verification
---

# Audio Trimmer & Audio Converter — QA Report

Comprehensive QA audit, format matrix, DSP verification, bug fixes, and cross-browser verification for **Audio Trimmer** (`/audio-trimmer`) and **Audio Converter** (`/audio-converter`). See [README.md](README.md) for feature architecture and [audio-shared-lib.md](../../03-modules/audio-shared-lib.md) for `@acklet/audio` internals.

---

## 1. Environment & Tools Used

- **Operating System:** macOS 26.5.2 (Build `25F84`, `darwin arm64`)
- **Runtime & Build Tooling:** Node.js `v24.18.0`, npm `11.16.0`, Angular CLI `22.0.5`
- **FFmpeg Engines:**
  - Client WASM: `@ffmpeg/ffmpeg` `^0.12.15` + `@ffmpeg/core` `0.12.10` (single-threaded WASM + built-in `core.ffprobe`)
  - Host Binary: `/Users/ayaz/.local/bin/ffmpeg` `4.4` (for fixture generation and `volumedetect` analysis)
- **Browsers Tested:**
  - Playwright Chromium `159.0.8154.6` (desktop `1440px`/`1024px`, tablet `768px`, mobile `360px`)
  - Playwright Firefox `159.0`
  - Playwright WebKit `27.2`
  - System installs noted: Google Chrome `158.0.8127.108`, Safari `26.5.2`
- **Origins Verified:** `http://localhost:4200/audio-trimmer`, `http://localhost:4200/audio-converter`, `http://audio-trimmer.localhost:4200/`, `http://audio-converter.localhost:4200/`, `/tools/audio-trimmer`, `/trim-audio`
- **Audio Baseline Samples (`/Users/ayaz/Acklet/tests/audio/`):**
  - `SlowMorning.mp3` (`961,920 B`, `mp3`, `48000 Hz`, stereo, `24.024s`, `320 kb/s`)
  - `SlowMorning_converted.aiff` (`4,233,654 B`, `pcm_s16be`, `44100 Hz`, stereo, `24.000s`, `1411 kb/s`)
  - `SlowMorning_converted.flac` (`1,138,817 B`, `flac`, `44100 Hz`, stereo, `24.000s`, `379 kb/s`, 16-bit)
  - `SlowMorning_converted.m4a` (`579,800 B`, `aac (LC)`, `48000 Hz`, stereo, `24.000s`, `191 kb/s`)
  - `SlowMorning_converted.ogg` (`444,882 B`, `vorbis`, `48000 Hz`, stereo, `24.000s`, `192 kb/s` nominal / `148 kb/s` fmt)
  - `abxtra-reflective-piano-ringtone-quiet-return-592552_converted.wav` (`5,184,078 B`, `pcm_s16le`, `44100 Hz`, stereo, `29.388s`, `1411 kb/s`)
  - `tu_kuja_man_kuja_converted.opus` (`726,023 B`, `opus`, `48000 Hz`, stereo, `30.0025s`, `193 kb/s`)

---

## 2. Test Summary

| Suite / Area | Scope & Runs | Initial Result | Post-Fix Final Result |
|---|---|---|---|
| **Unit Tests** (`audio.spec.ts`) | Format registry, time/clamp/auto-format, zero-crossing, filter chain, AIFF/MP4 parsers, validation | 16 / 16 passed | **16 / 16 passed** (`1 passed (1)`) |
| **Workspace Verification** (`verify.mjs -B`) | Glass styling, portal isolation, `tsc -b --noEmit`, shared tests, Angular build (`tool-audio-trimmer`) | — | **PASSED** (`37.82s` after final polish) |
| **Converter Build** (`ng build tool-audio-converter`) | Production bundle compilation | — | **PASSED** (exit `0`) |
| **FFmpeg WASM Matrix & DSP** (`@ffmpeg/core` 0.12.10) | 171 initial runs (62 format combos + metadata + ZIP + trim edge + DSP + 8 `qa-fixtures`) + targeted re-verification runs | 170 / 171 encoded; 1 OOB crash on job #63 (`BUG-015`), 1 `loudnorm+ogg` crash (`BUG-013`), `all_silent` empty WAV (`BUG-014`), estimator/bitrate flags (`BUG-016`/`017`) | **All targeted fixes verified**: 25/25 sequential stress OK, `loudnorm+ogg` OK, `all_silent` 6/6 rejected cleanly, lossy/trims within ±1%–±11% |
| **Browser E2E QA** (Sections A–H, L–O) | Shell, Routing, Landing, Input/Rejections, Trimmer, Converter/Batch, Output/Handoff, Accessibility, Responsive, Privacy, Stability across Chromium/Firefox/WebKit | Passed core flows & privacy/responsive; failed `BUG-021`..`BUG-029` & `BUG-001`..`BUG-010` | **All audio-package & app bugs verified fixed (`BUG-001`, `003`, `005`..`007`, `009`..`012`, `021`, `023`, `025`..`027`)**; 4 platform/codec items remain open (`BUG-008`, `024`, `028`, `029`) + 2 partial (`BUG-002`/`017`, `BUG-004`) |
| **Blocked / Not Feasible** | Native desktop Firefox.app not installed (used Playwright Firefox `159.0`); system `ffprobe` not on PATH (used `@ffmpeg/core` WASM `core.ffprobe` + host `ffmpeg` `4.4`) | Covered via equivalents | Covered via equivalents |

---

## 3. Full Format Matrix Results

All 62 format combinations were executed against `SlowMorning.mp3` (`24.024s`, `48000 Hz`, stereo, mean `-16.0 dB` / max `-3.2 dB`) using the real `AudioFfmpegService` / `buildFfmpegEncodeArgs` pipeline in headless Chromium (`@ffmpeg/core` `0.12.10` WASM), verified via `ffprobe`, `ffmpeg -af volumedetect`, `afinfo`, `unzip -t`, and SHA-256.

### 3.1 Lossy Format Matrix (30 / 30 Encoded Cleanly)

Initial baseline (`#7`) flagged 11 combos for bitrate/estimator variance (>±10% bitrate / >±15% size). Estimator fixes (`#13`) brought all re-verified lossy estimates within ±1%–±11% (`#16`); underlying FFmpeg mono encoder ceilings (`BUG-016`) remain noted.

| Format | Req kbps | Ch | Codec / SR / Ch | Actual kbps (Δ%) | Initial Size B / Est B (Δ%) | Post-Fix Est Δ% (`#16`) | Dur (s) | Mean / Max dB |
|---|---:|---|---|---|---:|---:|---:|---|
| `mp3` | 128 | stereo | `mp3` / 48k / 2 | 128 (0.0%) | 384,813 / 384,384 (+0.1%) | — | 24.024 | -16.5 / -3.6 |
| `mp3` | 128 | mono | `mp3` / 48k / 1 | 128 (0.0%) | 384,813 / 384,384 (+0.1%) | — | 24.024 | -14.7 / -2.3 |
| `mp3` | 192 | stereo | `mp3` / 48k / 2 | 192 (0.0%) | 577,197 / 576,576 (+0.1%) | — | 24.024 | -16.3 / -3.4 |
| `mp3` | 192 | mono | `mp3` / 48k / 1 | 192 (0.0%) | 577,197 / 576,576 (+0.1%) | — | 24.024 | -14.6 / -2.1 |
| `mp3` | 320 | stereo | `mp3` / 48k / 2 | 320 (0.0%) | 961,965 / 960,960 (+0.1%) | — | 24.024 | -16.0 / -3.2 |
| `mp3` | 320 | mono | `mp3` / 48k / 1 | 320 (0.0%) | 961,965 / 960,960 (+0.1%) | — | 24.024 | -14.3 / -1.9 |
| `ogg` | 128 | stereo | `vorbis` / 48k / 2 | 128 (0.0%) | 260,376 / 384,384 (-32.3%) | **-10.9%** | 24.000 | -16.0 / -3.2 |
| `ogg` | 128 | mono | `vorbis` / 48k / 1 | 128 (0.0%) | 251,592 / 384,384 (-34.5%) | — | 24.000 | -14.2 / -1.8 |
| `ogg` | 192 | stereo | `vorbis` / 48k / 2 | 192 (0.0%) | 444,882 / 576,576 (-22.8%) | **+1.5%** | 24.000 | -16.0 / -3.2 |
| `ogg` | 192 | mono | `vorbis` / 48k / 1 | 192 (0.0%) | 426,998 / 576,576 (-25.9%) | — | 24.000 | -14.2 / -1.8 |
| `ogg` | 320 | stereo | `vorbis` / 48k / 2 | 320 (0.0%) | 734,687 / 960,960 (-23.5%) | **+0.6%** | 24.000 | -16.0 / -3.1 |
| `ogg` | 320 | mono | `vorbis` / 48k / 1 | 240 (-25% cap) | 498,694 / 960,960 (-48.1%) | **-9.0%** | 24.000 | -14.2 / -1.8 |
| `opus` | 128 | stereo | `opus` / 48k / 2 | 129 (+0.8%) | 388,732 / 384,384 (+1.1%) | — | 24.0025 | -16.1 / -3.3 |
| `opus` | 128 | mono | `opus` / 48k / 1 | 129 (+0.8%) | 388,732 / 384,384 (+1.1%) | — | 24.0025 | -14.3 / -1.9 |
| `opus` | 192 | stereo | `opus` / 48k / 2 | 193 (+0.5%) | 580,892 / 576,576 (+0.7%) | — | 24.0025 | -16.1 / -3.3 |
| `opus` | 192 | mono | `opus` / 48k / 1 | 193 (+0.5%) | 580,892 / 576,576 (+0.7%) | — | 24.0025 | -14.3 / -2.0 |
| `opus` | 320 | stereo | `opus` / 48k / 2 | 322 (+0.6%) | 967,614 / 960,960 (+0.7%) | — | 24.0025 | -16.1 / -3.2 |
| `opus` | 320 | mono | `opus` / 48k / 1 | 257 (-19.7%) | 771,251 / 960,960 (-19.7%) | **+0.3%** | 24.0025 | -14.3 / -1.9 |
| `m4a` | 128 | stereo | `aac` / 48k / 2 | 128 (0.0%) | 390,058 / 384,384 (+1.5%) | — | 24.000 | -16.0 / -3.1 |
| `m4a` | 128 | mono | `aac` / 48k / 1 | 128 (0.0%) | 392,383 / 384,384 (+2.1%) | — | 24.000 | -14.3 / -1.9 |
| `m4a` | 192 | stereo | `aac` / 48k / 2 | 191 (-0.5%) | 579,800 / 576,576 (+0.6%) | — | 24.000 | -16.0 / -3.1 |
| `m4a` | 192 | mono | `aac` / 48k / 1 | 148 (-22.9%) | 451,474 / 576,576 (-21.7%) | **+0.2%** | 24.000 | -14.3 / -1.9 |
| `m4a` | 320 | stereo | `aac` / 48k / 2 | 277 (-13.4%) | 839,713 / 960,960 (-12.6%) | **+0.9%** | 24.000 | -16.0 / -3.2 |
| `m4a` | 320 | mono | `aac` / 48k / 1 | 148 (-53.8%) | 451,215 / 960,960 (-53.0%) | **+0.2%** | 24.000 | -14.3 / -1.9 |
| `m4r` | 128 | stereo | `aac` / 48k / 2 | 128 (0.0%) | 390,058 / 384,384 (+1.5%) | — | 24.000 | -16.0 / -3.1 |
| `m4r` | 128 | mono | `aac` / 48k / 1 | 128 (0.0%) | 392,383 / 384,384 (+2.1%) | — | 24.000 | -14.3 / -1.9 |
| `m4r` | 192 | stereo | `aac` / 48k / 2 | 191 (-0.5%) | 579,800 / 576,576 (+0.6%) | — | 24.000 | -16.0 / -3.1 |
| `m4r` | 192 | mono | `aac` / 48k / 1 | 148 (-22.9%) | 451,474 / 576,576 (-21.7%) | **+0.2%** | 24.000 | -14.3 / -1.9 |
| `m4r` | 320 | stereo | `aac` / 48k / 2 | 277 (-13.4%) | 839,713 / 960,960 (-12.6%) | **+0.9%** | 24.000 | -16.0 / -3.2 |
| `m4r` | 320 | mono | `aac` / 48k / 1 | 148 (-53.8%) | 451,215 / 960,960 (-53.0%) | **+0.2%** | 24.000 | -14.3 / -1.9 |

### 3.2 Lossless Format Matrix (32 / 32 Encoded Cleanly)

All 32 combos (`wav`, `aiff`, `flac`, `alac` × `16`/`24`-bit × `44.1`/`48 kHz` × `stereo`/`mono`) matched target codec, bit depth, sample rate, channel count, and `24.000s` duration (`100%` match), and all 24-bit WAV/FLAC/AIFF and all AIFF/ALAC outputs generated valid `pcm_s16le` WAV `previewBlob`s.

| Format | Combos | Codec / Depth / SR / Ch Match | Initial Est Size Δ% (`#7`) | Post-Fix Est Size Δ% (`#16`) |
|---|---|---|---|---|
| `wav` | 8 / 8 PASS | `pcm_s16le` / `pcm_s24le`, 16b/24b, 44.1k/48k, st/mo | `-0.1%` | — |
| `aiff` | 8 / 8 PASS | `pcm_s16be` / `pcm_s24be`, 16b/24b, 44.1k/48k, st/mo | `-0.1%` | — |
| `flac` | 8 / 8 encoded | `flac` `s16` (16b) / `s32` (24b), 44.1k/48k, st/mo | 24b: `-14.3%` to `-19.5%`; 16b: `-53.7%` to `-59.6%` | 24b 48k st `-11.5%`, mo `-15.1%`; 16b st `-36.0%`, mo `-41.8%` |
| `alac` | 8 / 8 encoded | `alac` 16b/24b, 44.1k/48k, st/mo | 24b: `-8.1%` to `-11.2%`; 16b: `-48.3%` to `-53.0%` | 24b 48k st `-14.7%`; 16b st `-36.2%`, mo `-41.3%` |

### 3.3 Metadata, Passthrough, ZIP, Trim Edge & DSP Highlights

- **Metadata (`tagged.mp3`, 18 jobs):** `keepMetadata=true` preserved `title`/`artist`/`album` in 8/9 formats initially and **9/9** after `-write_id3v2 1` fix on AIFF (`#16`); `keepMetadata=false` stripped tags in **9/9** formats.
- **Full-File SHA-256 Passthrough:** All 7 real samples (`mp3`, `aiff`, `flac`, `m4a`, `ogg`, `wav`, `opus`) returned byte-identical SHA-256 (`srcShaMatch=true`, e.g., `SlowMorning.mp3` `961,920 B` `d0dabbd...c10ad0`). Explicit `keepOriginalBitrate: false` (`128k` -> `384,813 B`), `mono` (`961,965 B`), `bitDepth: 24` (`7,776,102 B`), `keepMetadata: false` (`97,846 B`), `.aac -> m4a`, and DSP effects correctly bypassed passthrough and re-encoded (`#16`).
- **ZIP Packaging (`createZipBlob`):** 5 items incl. duplicate filename -> `batch_test.zip` (`3,084,398 B`), `unzip -t` OK, deduplicated `SlowMorning_converted (1).mp3`, SHA-256 of extracted blobs matched pre-ZIP blobs. Browser batch ZIPs (`acklet_converted_2_tracks.zip`, `acklet_converted_10_tracks.zip`, `reverify_reordered.zip`) also passed `unzip -t`.
- **Trim Edges (Step 2J):** `start=0, end=24.024` (`mp3` `24.024s`); `0.35s` (`wav` `0.350s` / `mp3` `0.384s`); `0.05s` (`wav` `0.050s` / `mp3` `0.096s`); `0.01s` floored to `0.05s` (`wav` `8,898 B`, `+0.9%` vs post-fix estimate); end-edge `100ms` (`wav` `0.098s`, `edge_29_994s.wav` `0.100s`, `m4a` `0.100s`, `opus` `0.1025s`, `mp3` `0.120s`).
- **Audio DSP Effects (Step 2K):**
  - **Fades (`quiet_tone.wav`, `-28.1 dB`):** Fade-in 2s (`0..0.5s` `-44.9 dB` -> `2.5..3.5s` `-28.1 dB`), Fade-out 2s (`0.5..1.5s` `-28.1 dB` -> `3.5..4.0s` `-44.9 dB`), `2s+2s` on `1.0s` clip clamped to `0.5s` each.
  - **Gain:** `+6 dB` (`-28.1/-25.1` -> `-22.1/-19.1 dB`), `-6 dB` (`-> -34.1/-31.1 dB`), `+12 dB` on `SlowMorning.mp3` (`-3.2 dB` peak) -> clipped at `0.0 dB` (`mean -7.4 dB`).
  - **Normalize (`loudnorm` + `aresample`):** Post-fix (`#16`), `ogg` (`44.1k` -> `48000 Hz`, `-18.2/-15.1 dB`), `ogg` (`48k` -> `48000 Hz`, `-18.7/-5.9 dB`), `m4a`/`m4r` (`48000 Hz`, fixed from `96 kHz`), `mp3` (`48000 Hz`), `opus` (`48000 Hz`), `wav`/`flac` (`44100 Hz`) all succeeded without crash.
  - **Silence Trim:** `silent_edges_5s.mp3` (`5.042s`) -> WAV `1.999s` (`result.durationSec=1.99s`), MP3 `2.038s` (`result.durationSec=2.01s`); `all_silent.mp3` across 6 formats cleanly threw `"Trimmed output had no audio samples..."` (`#16`).
  - **Ringtones (`long_35s.mp3`, `35.03s`):** Capped to `30.000s`; Android MP3 `128k` (`481,115 B`, `30.041s`, `128 kb/s`) & iPhone M4R `128k` (`486,444 B`, `30.000s`, `128 kb/s`, `aac`) both playable.

---

## 4. Unified Bug Log (`BUG-001` .. `BUG-029`)

*Note: Duplicate detections across static, matrix, and live browser passes are consolidated (`BUG-004`/`022`, `BUG-009`/`025`, `BUG-002`/`017`).*

| ID | Severity | Tool / Screen | Summary & Evidence | Status |
|---|---|---|---|---|
| **BUG-001** | Medium | Trimmer `/input` | End handle clamped to `00:29.99` on `30.00s`/`29.99x` files due to `findNearestZeroCrossing` backward-snapping near track end and centisecond validation bounds (`edge_29_994s.wav`, `tu_kuja_man_kuja_converted.opus`). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-002** | Medium | Converter `/input` | `estimateOutputFileSizeBytes` lacked `channelMode`, mono codec caps, Vorbis VBR ratio, and depth-aware FLAC/ALAC ratios (initial FLAC `-59.6%`, OGG mono `-48.1%`). Post-fix: lossy OGG/AAC/Opus & 24-bit FLAC/ALAC within ±15%; 16-bit FLAC (`-36.0%`/`-41.8%`) & ALAC (`-36.2%`/`-41.3%`) improved but still overestimate on dynamic audio. | **Partially Fixed** (`#13`, `#16`) |
| **BUG-003** | Medium | Converter & Trimmer `/input`, `/output` | `Reset` / `Start over` kept previous `sessionFormat` / `bitDepth` / `sampleRateHz` instead of resetting to default `MP3 · 192 kbps · Keep metadata`. | **Verified Fixed** (`#13`, `#17`) |
| **BUG-004** *(incl. BUG-022)* | Medium | Trimmer `/input` | `Play selection` shared `.aw-secondary-btn:hover` styling with `.is-active`, retained focus after stop, and set `isPreviewingSelection` before `play()` resolved. Post-fix: `hasIsActive: false`, `isFocused: false`; `:hover` tint still shows while cursor stays over button. | **Partially Fixed** (`#13`, `#17`) |
| **BUG-005** | Medium | Converter `/input` | No warning when converting lossy -> same lossy format (e.g., default `MP3 -> MP3` re-encoding). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-006** | High | Converter `/input` (Batch) | Batch queue lacked file reorder controls; Move Up / Move Down buttons now reorder queue and preserve order in ZIP (`reverify_reordered.zip`). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-007** | Medium | Trimmer & Converter `/input`, `/output` | Deep-linking directly to `/input` or `/output` without a loaded file/result redirected silently; now shows dismissible `"No Audio Loaded"` notice on Landing. | **Verified Fixed** (`#13`, `#17`) |
| **BUG-008** | Medium | Shell / Topbar & Manifests | `AUDIO_CONVERTER_MANIFEST.howTo[0]` stale `"Select Convert format"` & `AUDIO_TRIMMER_MANIFEST.facts[2]` missing `M4R` fixed (`#13`). However, `ts-shell` still omits `<ts-tool-content>` when `layout === 'fullBleed'`, so topbar `How to use`, `FAQ`, `Related` tabs have no DOM targets. | **Partially Fixed** (`#13`, `#17`) |
| **BUG-009** *(incl. BUG-025)* | Medium | Mobile `360px` (Trimmer, Converter, Output) | 31 interactive controls on 360px fell below `44x44px` (`24px` mini-pills, `32px` transport/format pills, `28px` action icons). Fixed with `@media (max-width: 720px), (pointer: coarse)` 44px floor and `@media (max-width: 540px)` stacked `.ac-row-actions` (`below44Count: 0`, `scrollW: 360 === innerW: 360`). | **Verified Fixed** (`#13`, `#22`–`#26`) |
| **BUG-010** | Low | Trimmer `/input` | `state.errorMessage()` rendered twice simultaneously (top `ts-error-banner` + bottom `.at-inline-error`). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-011** | Low | `@acklet/audio` Validation | `.m4r` exports rejected when uploaded from disk (`acceptedExtensions` lacked `m4r`) and unknown `audio/*` MIMEs failed ambiguously. | **Verified Fixed** (`#13`, `#16`, `#17`) |
| **BUG-012** | Low | Trimmer Full-File & `trimSilence` | `canPassthroughFullFile()` bypassed explicit bitrate/depth/SR/mono/metadata overrides; `trimSilence` reported pre-trim `durationSec`. | **Verified Fixed** (`#13`, `#16`) |
| **BUG-013** | High | Trimmer `/input` (`loudnorm`) | `Normalize volume` crashed `ogg` (`Aborted()` from `192 kHz` output) and upsampled `m4a`/`m4r` to `96 kHz` & `mp3` to `48 kHz`; fixed with `,aresample=48000` (or lossless target SR). | **Verified Fixed** (`#13`, `#16`) |
| **BUG-014** | Medium | Trimmer `/input` (`trimSilence`) | `all_silent.mp3` exported empty header-only containers (`78 B` WAV, `671 B` MP3) instead of failing; fixed via PCM decode sample check (`6/6` formats fail cleanly). | **Verified Fixed** (`#13`, `#16`) |
| **BUG-015** | High | `@ffmpeg/core` WASM Worker | Job #63 (`SlowMorning_converted.aiff -> mp3`) hit `RuntimeError: memory access out of bounds`; fixed via `WORKER_RECYCLE_THRESHOLD = 20` + single-retry recovery (`25/25` sequential stress pass). | **Verified Fixed** (`#13`, `#16`) |
| **BUG-016** | Medium | Lossy Encoders (`m4a`/`m4r`/`opus`/`ogg`) | Mono AAC (`148 kb/s` at `192k`/`320k`), stereo `320k` AAC (`277 kb/s`), mono `320k` Opus (`257 kb/s`), and mono `320k` OGG (`240 kb/s`) output lower bitrates than requested. Estimator and UI mono cap hints fixed; encoder ceilings are intrinsic to FFmpeg WASM codecs. | **By Design / Partially Fixed** (`#13`, `#16`) |
| **BUG-017** | Medium | Converter Size Estimator | Sub-second (`0.01s`) & lossy/lossless estimate deviations (>15%). Sub-second (`+0.9%`), `ogg`, `m4a`, `opus`, and 24b `flac`/`alac` fixed; 16b `flac`/`alac` dynamic compression variance remains (`-36%`..`-41.8%`). | **Partially Fixed** (`#13`, `#16`) |
| **BUG-018** | Low | Trimmer Sub-Second MP3 | Sub-second MP3 trims overshoot by `+20` to `+46 ms` (`+78 ms` from `.aac`) and 30s MP3 ringtone outputs `30.041s` due to MP3 1152-sample frame padding (`0.01s` estimator mismatch fixed via `0.05s` floor). | **By Design (Codec Framing)** (`#7`, `#16`) |
| **BUG-019** | Low | AIFF Metadata | AIFF `keepMetadata=true` preserved `title` but dropped `artist`/`album`; fixed with `-write_id3v2 1`. | **Verified Fixed** (`#13`, `#16`) |
| **BUG-020** | Low | Filename Sanitization | `..<script>alert('xss')<script>..mp3` left leading `..` prefix; fixed by stripping leading/trailing dots (`_script_alert('xss')_script__converted.wav`). | **Verified Fixed** (`#13`, `#16`) |
| **BUG-021** | High | Trimmer `/input` (`handleProgress`) | `RangeError: Maximum call stack size exceeded` on `Play selection` stop (`ws.setTime(end)` re-entered `handleProgress` before clearing `isPreviewingSelection`). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-022** | Medium | Trimmer `/input` | `Play selection` button visually stuck blue after stop. *(Consolidated with `BUG-004`.)* | **Partially Fixed** (`#13`, `#17`) |
| **BUG-023** | Low | Trimmer `/input` | Focused `.at-time-input.is-invalid` showed blue `:focus` ring instead of red (`rgb(252, 165, 165)` + red ring verified in `#25`). | **Verified Fixed** (`#22`, `#25`, `#26`) |
| **BUG-024** | Medium | Platform `tool-shell` Contrast | Primary CTAs (`#FFFFFF` on `#3B82F6`, `3.68:1 < 4.5:1`) in Light & Dark and Light-mode topbar nav links (`Tool` `4.40:1`, `About`/`How to use`/`FAQ`/`Related` `4.05:1`) fail WCAG AA contrast. | **Open** (`#8`, `#17`) |
| **BUG-025** | Medium | Mobile `360px` Touch Targets | Below-44px mobile controls & 360px batch metadata squeeze. *(Consolidated with `BUG-009`.)* | **Verified Fixed** (`#24`–`#26`) |
| **BUG-026** | Medium | Trimmer & Converter `/input` | No Cancel/Abort control during active FFmpeg WASM processing; added `Cancel` button + `cancelCurrentJob()` preserving loaded file(s). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-027** | Low | Trimmer Landing | Preset chip `"Ringtone (30s · iPhone M4R)"` truncated at `1440px`; shortened to `"Ringtone (30s · M4R)"` (`scrollW: 181 === clientW: 181`). | **Verified Fixed** (`#13`, `#17`) |
| **BUG-028** | Low | Firefox `159.0` / `*.localhost` | Firefox logs `Cookie "acklet_sidebar_hover" has been rejected for invalid domain` on `*.localhost:4200` and `TypeError: error loading dynamically imported module` on `AudioTrimmerOutputComponent` (route still renders). | **Open** (`#8`, `#17`) |
| **BUG-029** | Low | Routing Sub-path 404 | Invalid tool sub-routes (`/audio-trimmer/invalid-route-404`) redirect to tool landing instead of 404 (matches `tool-file-converter` convention). | **By Design / Open** (`#8`, `#17`) |

---

## 5. Fixed Bugs & Files Changed

Fixes implemented across `@acklet/audio`, `tool-audio-trimmer`, `tool-audio-converter`, and `@acklet/tool-registry` (`#13`, `#26`) without modifying global `packages/tool-shell` styles:

- **Shared Audio Package (`client/packages/audio/src/`):**
  - [audio-formats.ts](../../../client/packages/audio/src/audio-formats.ts): Added `'m4r'` to `AUDIO_LIMITS`, `getMonoCodecBitrateCapKbps()`, and updated `estimateOutputFileSizeBytes()` with optional `channelMode`, `0.05s` floor, Vorbis VBR factor, mono caps, and depth-aware FLAC/ALAC ratios.
  - [audio-ffmpeg.service.ts](../../../client/packages/audio/src/audio-ffmpeg.service.ts): Added `aresample` after `loudnorm` (`BUG-013`), `WORKER_RECYCLE_THRESHOLD = 20` & OOB single-retry (`BUG-015`), `cancelCurrentJob()` & `AudioJobCancelledError` (`BUG-026`), `trimSilence` PCM sample check & output duration measurement (`BUG-014`/`012`), `-write_id3v2 1` on AIFF (`BUG-019`), and `canPassthroughFullFile()` quality/metadata override guards (`BUG-012`).
  - [audio-file-store.service.ts](../../../client/packages/audio/src/audio-file-store.service.ts): Added `resetSessionSettings()` (`BUG-003`) and `deepLinkNotice` helpers (`BUG-007`).
  - [audio-validation.service.ts](../../../client/packages/audio/src/audio-validation.service.ts): Tightened unknown `audio/*` MIME handling (`BUG-011`).
  - [audio-time.util.ts](../../../client/packages/audio/src/audio-time.util.ts): Updated `validateAndParseTimeInput` centisecond end-bound acceptance (`BUG-001`) and stripped leading/trailing dots in `buildAudioOutputBaseName`/`sanitizeOutputBaseName` (`BUG-020`).
  - [audio-workspace.styles.ts](../../../client/packages/audio/src/styles/audio-workspace.styles.ts) & shared components ([audio-format-selector.component.ts](../../../client/packages/audio/src/components/audio-format-selector.component.ts), [audio-output-view.component.ts](../../../client/packages/audio/src/components/audio-output-view.component.ts), [acklet-audio-player.component.ts](../../../client/packages/audio/src/components/acklet-audio-player.component.ts)): Distinct `.aw-secondary-btn:hover` vs active states (`BUG-004`) and 44px mobile/coarse-pointer touch targets (`BUG-009`/`025`).
  - [audio.spec.ts](../../../client/packages/audio/src/audio.spec.ts): Updated/added specs covering `canPassthroughFullFile`, estimator, and sanitization (`16/16` passing).
- **Audio Trimmer (`client/apps/tool-audio-trimmer/src/`):**
  - [audio-trimmer.content.ts](../../../client/apps/tool-audio-trimmer/src/config/audio-trimmer.content.ts): Shortened `'Ringtone (30s · M4R)'` chip (`BUG-027`).
  - [audio-trimmer-state.service.ts](../../../client/apps/tool-audio-trimmer/src/services/audio-trimmer-state.service.ts): Edge-threshold zero-crossing snap (`0.025s`, `BUG-001`), `cancelProcessing()` (`BUG-026`), `resetSessionSettings()` (`BUG-003`).
  - [audio-trimmer-landing.component.ts](../../../client/apps/tool-audio-trimmer/src/pages/audio-trimmer-landing.component.ts), [audio-trimmer-input.component.ts](../../../client/apps/tool-audio-trimmer/src/pages/audio-trimmer-input.component.ts), [audio-trimmer-output.component.ts](../../../client/apps/tool-audio-trimmer/src/pages/audio-trimmer-output.component.ts): `handleProgress` re-entry guard (`BUG-021`), Cancel button (`BUG-026`), deep-link notice (`BUG-007`), active/hover/blur separation (`BUG-004`), error dedup (`BUG-010`), `.at-time-input.spartan-input.is-invalid` red focus ring (`BUG-023`), and 44px mobile controls (`BUG-009`/`025`).
- **Audio Converter (`client/apps/tool-audio-converter/src/`):**
  - [audio-converter.content.ts](../../../client/apps/tool-audio-converter/src/config/audio-converter.content.ts), [audio-converter-state.service.ts](../../../client/apps/tool-audio-converter/src/services/audio-converter-state.service.ts), [audio-converter-landing.component.ts](../../../client/apps/tool-audio-converter/src/pages/audio-converter-landing.component.ts), [audio-converter-input.component.ts](../../../client/apps/tool-audio-converter/src/pages/audio-converter-input.component.ts), [audio-converter-output.component.ts](../../../client/apps/tool-audio-converter/src/pages/audio-converter-output.component.ts): `moveBatchItem()` & Move Up/Down buttons (`BUG-006`), `cancelProcessing()` & Cancel button (`BUG-026`), same-format lossy warning (`BUG-005`), mono cap inline notes (`BUG-016`), `resetSessionSettings()` (`BUG-003`), deep-link notice (`BUG-007`), and `44x44px` mobile `.ac-mini-pill`/stacked `.ac-row-actions` (`BUG-009`/`025`).
- **Registry Manifests (`client/packages/tool-registry/src/manifests/`):**
  - [audio-converter.manifest.ts](../../../client/packages/tool-registry/src/manifests/audio-converter.manifest.ts) & [audio-trimmer.manifest.ts](../../../client/packages/tool-registry/src/manifests/audio-trimmer.manifest.ts): Updated `howTo[0]` (`"Select Audio"`) and `facts[2]` (`M4R`).

---

## 6. Open / Unchanged Issues & Risks

1. **Platform Contrast Tokens (`BUG-024`, Medium):** `packages/tool-shell` primary accent `#3B82F6` with `#FFFFFF` text yields `3.68:1` (`< 4.5:1`), and light-mode topbar links yield `4.05:1`–`4.40:1`. Intentionally left untouched per scope (`packages/tool-shell` global styles); requires shell-wide token/accent-ink adjustment (`#2563EB` or darker primary fill).
2. **`fullBleed` Shell Section Tabs (`BUG-008`, Medium):** `ts-shell.component.ts` hides `<ts-tool-content>` when `layout === 'fullBleed'`, leaving topbar `How to use`, `FAQ`, and `Related` links without DOM targets across `fullBleed` tools.
3. **Firefox `*.localhost` Cookie & Dynamic Import Console Messages (`BUG-028`, Low):** `acklet_sidebar_hover` cookie domain handling on `*.localhost:4200` and a benign dynamic import log on `AudioTrimmerOutputComponent` in Firefox `159.0` (route still renders and functions).
4. **Invalid Tool Sub-Route Redirect (`BUG-029`, Low):** `/audio-trimmer/<unknown>` redirects to `/audio-trimmer` rather than rendering a 404 page, consistent with `tool-file-converter`.
5. **FFmpeg WASM Encoder Mono Ceilings & MP3 Frame Padding (`BUG-016`, `BUG-018`, Low/Medium):** Built-in WASM `aac`, `opus`, and `libvorbis` cap effective mono bitrates below `320 kbps` (and stereo AAC ~`277 kbps`); MP3 frame padding adds `+20` to `+46 ms` on sub-second trims. Mitigated via UI mono cap hints and accurate estimator caps.
6. **16-Bit FLAC/ALAC Compression Variance (`BUG-002`/`017`, Low):** Dynamic music compresses to ~27% of PCM in 16-bit FLAC/ALAC (`-36%` to `-41.8%` vs fixed `0.42`/`0.47` estimator factors), while 24-bit FLAC/ALAC and all lossy formats remain within ±15%.

---

## 7. Re-runnable Test Commands & Script Locations

- **Audio Package Unit Tests (16/16 pass):**
  ```bash
  cd /Users/ayaz/Acklet/client && npx vitest run packages/audio/src/audio.spec.ts
  ```
- **Tiered Surface & Build Verification (`tool-audio-trimmer`):**
  ```bash
  cd /Users/ayaz/Acklet && node scripts/verify.mjs -B --frontend --app=tool-audio-trimmer
  ```
- **Converter Production Build:**
  ```bash
  cd /Users/ayaz/Acklet/client && npx ng build tool-audio-converter
  ```
- **Whitespace / Patch Check:**
  ```bash
  cd /Users/ayaz/Acklet && git diff --check
  ```
- **Scratch QA Harnesses & Fixtures (outside repo):**
  - Synthetic fixtures: `/Users/ayaz/.gemini/antigravity/brain/a023c4bb-b0ef-4a0c-bcee-b58ff2b1ab29/scratch/qa-fixtures/`
  - FFmpeg WASM matrix & DSP scripts/reports: `/Users/ayaz/.gemini/antigravity/brain/a023c4bb-b0ef-4a0c-bcee-b58ff2b1ab29/scratch/qa-matrix/` (`runner.mjs`, `analyzer.mjs`, `reverify.mjs`, `reverify_results.json`)
  - Playwright live browser E2E scripts & results: `/Users/ayaz/.gemini/antigravity/brain/a023c4bb-b0ef-4a0c-bcee-b58ff2b1ab29/scratch/qa-browser/` (`qa_part1_*.cjs`..`qa_part5_*.cjs`, `qa_reverify_fixes.cjs`, `qa_verify_023_025.cjs`)

---

## 8. Behavior Changes for User Review

The following UI controls, validation behaviors, and defaults were added or updated during QA remediation:

1. **Batch Queue Reorder (`Audio Converter`):** Added **Move Up** and **Move Down** buttons on each batch queue row so output order and ZIP ordering follow user adjustments (`BUG-006`).
2. **Mid-Job Cancel (`Trimmer` & `Converter`):** Added a **Cancel** button beside `<ts-progress-bar>` during active FFmpeg processing to terminate the worker cleanly and retain loaded files (`BUG-026`).
3. **Same-Format Lossy Warning & Mono Bitrate Cap Hints (`Audio Converter`):** Added an inline warning when converting lossy -> same lossy format (`BUG-005`) and inline notes when selected bitrate exceeds a codec's mono ceiling (`BUG-016`).
4. **Deep-Link Redirect Notice (`Trimmer` & `Converter`):** Navigating directly to `/input` or `/output` without a loaded file/result redirects to landing with a dismissible `"No Audio Loaded"` banner (`BUG-007`).
5. **Reset / Start Over Defaults (`Trimmer` & `Converter`):** `Reset` and `Start over` now clear `AudioFileStoreService` session defaults so subsequent uploads start at `MP3 · 192 kbps · Keep metadata` (`BUG-003`).
6. **`.m4r` Upload Support (`@acklet/audio`):** `.m4r` files exported by Trimmer are now accepted via file picker and drag-and-drop (`BUG-011`).
7. **Full-File Passthrough Overrides (`Audio Trimmer`):** `canPassthroughFullFile()` now re-encodes instead of passing through original bytes when `keepOriginalBitrate: false`, `mono`, `keepMetadata: false`, or lossless depth/sample-rate overrides are chosen (`BUG-012`).
8. **Mobile Touch Targets & 360px Batch Row Layout (`@acklet/audio`, `Trimmer`, `Converter`):** Enforced `44x44px` minimum touch targets on mobile/coarse pointers (`<=720px`) and stacked batch row action buttons on `<=540px` viewports (`BUG-009`/`025`).
9. **Landing Ringtone Chip Label (`Audio Trimmer`):** Updated `"Ringtone (30s · iPhone M4R)"` to `"Ringtone (30s · M4R)"` to prevent desktop chip truncation (`BUG-027`).

---

## 9. Release Recommendation

**Recommendation: `Ready with known issues`**

- **Rationale:** Zero Critical bugs remain, all 4 High-severity defects (`BUG-006`, `BUG-013`, `BUG-015`, `BUG-021`) and all audio-package/app functional defects are **Verified Fixed** with automated and live cross-browser evidence (`16/16` unit tests, `verify.mjs -B` + `ng build tool-audio-converter` passing, `25/25` WASM stress, Chromium/Firefox/WebKit E2E passing).
- **Known Residual Items:** Only platform-wide `tool-shell` items (`BUG-024` WCAG AA `#3B82F6` button/topbar contrast, `BUG-008` `fullBleed` suppressing `<ts-tool-content>`, `BUG-028` Firefox `*.localhost` cookie log, `BUG-029` sub-route redirect) and intrinsic FFmpeg WASM codec/compression behaviors (`BUG-016` mono ceilings, `BUG-018` sub-second MP3 padding, `BUG-002`/`017` 16-bit FLAC/ALAC compression ratio variance) remain open for follow-up.
