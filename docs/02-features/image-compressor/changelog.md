---
title: "Image Compressor — Curated Engineering Changelog (§24–34)"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-compressor/architecture]]"
  - "[[02-features/image-compressor/responsive-ui]]"
  - "[[02-features/image-compressor/3-Reference/benchmarks]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]]"
  - "[[08-archive/tools/image-compressor/root-image-compressor]]"
depends_on:
  - "[[02-features/image-compressor/README]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
tags:
  - feature
  - image-compressor
  - changelog
---

# Image Compressor — Curated Engineering Changelog (§24–34)

Part of [[00-index/features-moc]] and [[02-features/image-compressor/README]]. Curated summary of engineering milestones §24–34 originally recorded in [[08-archive/tools/image-compressor/root-image-compressor]], aligned with [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]] and [[04-decisions/ADR-008-unified-acklet-blue-and-spartan-shell]].

## 1. Basic Information
- **Summary:** Chronological engineering changelog for Acklet Image Compressor covering core feature delivery (§24–25), modal/engine refinements (§26–29), unified `ResultStatus` and license audit (§30), achievable size intelligence (§31), priority/transforms/TIFF overhaul (§32), and Download/Home UI polish (§33–34).
- **Purpose:** Preserves key design decisions, behavioral invariants, and superseded features (such as the removed `#s=` shareable settings hash and Output `More` menu) without duplicating 1,900 lines of raw archival logs.
- **Scope:**
  - **In scope:** Curated §24–34 milestones and architectural shifts.
  - **Out of scope:** Raw full-text historical logs (retained read-only in [[08-archive/tools/image-compressor/root-image-compressor]]).
- **Entry Point / URL:** Companion to [[02-features/image-compressor/README]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `image-compressor` · `surface:` `tools` · `execution_mode:` `browser`
  - Source files: [`client/apps/tool-image-compressor/src/`](../../../client/apps/tool-image-compressor/src/tool.config.ts)

### Curated Milestones (§24–34)
- **§24–25 — Seven Core Features & Quality Control Foundation:**
  - Shipped Honest Result Labels (`honest-label.util.ts`), Side-by-Side Same-Scale Preview with 800% Pixel Zoom (`preview-scale.util.ts`), live 300ms-debounced target preview (`AbortController`), Keep Original Dimensions by default (`resize.enabled = false`), Local-Only Privacy Badge (`network-isolation.spec.ts`), Before-You-Download Report Modal (`download-report.util.ts`), DevTools-matched `95%` Preview Modal height, and `COMPRESSOR_CONFIG.defaultMinSavingPercent = 10` cascade.
- **§26 — Round 2 UX, Customize Input Reliability & Toolbar Centering:**
  - Converted target numeric input to `<input type="text" inputmode="decimal">` so multi-digit typing and `Ctrl/Cmd+A` selection are never overwritten mid-keystroke; added `blur`/Enter clamping (`5%–100%`) and accurate KB↔MB unit conversion.
  - Centered Preview zoom controls via 3-column grid (`1fr auto 1fr`); isolated modal drafts (`lastInitializedItemId`); removed Batch Average banner and per-card Working Compress buttons in favor of unified `Compress all`.
- **§27 — Intelligent Dual-Mode Engine & Batch Polish:**
  - Separated `Default Compression Mode` (`compressionMode: 'default'`) from `Custom Target Mode` (`compressionMode: 'custom-target'`) via explicit `isExplicitTargetSize || isExplicitPercentageReduction` detection (`image-compression.service.ts`), ensuring dynamic defaults never trigger strict target failure states.
  - Added smart default reduction bands by file size (`<100 KB`: 5–10%, `100 KB–1 MB`: 10–30%, `1–2 MB`: 30–40%, `>2 MB`: 40%+), `[Apply]` vs `[Compress]` contextual modal CTA, and single-row inline filename rename expansion.
- **§28 — Format Safety, Two-Stage Workflow & Decluttering:**
  - Removed cross-format trial loops when `outputFormat === 'original'` so PNG/JPG/WebP/AVIF formats never change silently; decoupled Stage 1 (`Pending`) from Stage 2 (`Completed`); replaced per-card completion toasts with one batch toast; renamed `"Auto"` badge to `"Best"`; removed `.card-target-line` clutter from card metrics.
- **§29 — Xiaolin Wu Quantization, Lossless Stripping & Deep Target Search:**
  - Replaced Canvas-only 32-bit PNG bottleneck with `WuColorQuantizer` (`33×33×33` 3D color cube, 16–256 colors) + serpentine Floyd-Steinberg dithering + Color Type 3 `PLTE`/`tRNS` assembly (`image-optimizer.util.ts`).
  - Added `optimizeJpegLossless` (APP1–APP15/COM strip) and `optimizePngLossless` (ancillary chunk strip + Deflate level 9); lowered quality search floor down to Q5/Q2 for extreme targets; fixed small-file (`<2 KB`) byte-unit defaults and SVG minification.
- **§30 — Phase 1 `ResultStatus` Model, License Audit & Phase 2 Gate:**
  - Standardized `ResultStatus` (`result-status.util.ts`) across cards, headlines, console logs, and downloaded blobs.
  - Rejected `libimagequant` (GPLv3) and `gifsicle` (GPLv2) in favor of Apache-2.0 `@jsquash/{jpeg,oxipng,webp}` and MIT/public-domain Xiaolin Wu quantization ([[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]).
  - Passed all 8 Phase 2 benchmark gate fixtures ([[02-features/image-compressor/3-Reference/benchmarks]]).
- **§31 — Phase 4: `AchievableSizeDiscoveryService` & Feasibility Accuracy:**
  - Eliminated synthetic percentage quick chips (`80%/55%/30%`) and `"Suggested: X KB"` prompts; added real-codec probing in `achievable-size-discovery.service.ts` with `<= 512 B` quantization parity safeguard and honest `"Target of X KB cannot be achieved (minimum achievable: Y KB)"` explanations.
  - Suppressed `"Converted to <format>"` badges unless user explicitly changed format.
- **§32 — 3-Tier Priority Flow, "No reduction" Removal, Transforms & TIFF:**
  - Enforced 3-tier `resolveEffectiveSettings` priority (individual > global > Working card estimate), purged `.no-reduction-tag` / `"We could not make these images smaller."`, implemented live 90° rotate/flip dimension swap (`TransformService`), added full `TiffCodec.decode` (II/MM, LZW, PackBits, Deflate, 8/16-bit), and ran 20-fixture estimate-vs-result benchmarks ([[02-features/image-compressor/3-Reference/benchmarks]]).
- **§33 — Combined Download Pill, Direct Card Save & `monitor-smartphone` Icon:**
  - Unified Output `Download` into a 48px pill (`.output-download-control-group`) with 4-item `Save to` dropdown (`Download to device`, `Google Drive`, `Dropbox`, `Copy to clipboard`), removed card-level Save dropdowns in favor of direct 1-click download + adjacent `.card-btn-share`, and standardized device icons to `monitor-smartphone` (`ts-icon-map.ts`).
- **§34 — Removal of `#s=` Shareable Link & Output `More` Button + Chevron Hit Target:**
  - Removed `#s=` URL hash settings serialization and `.shared-link-note-banner` (superseded by card/shell sharing and report exports).
  - Removed `.more-menu-wrapper` from the Output header so only `Download` pill + `Back` remain.
  - Refactored `.hero-select-chevron-btn` to a full-height 44px flex target and cleaned temporary inspection PNGs/scripts (retaining [[02-features/image-compressor/1-Progress/ui-audit-findings]]).

## 3. Goals
- Maintain a concise, accurate chronological record of behavioral shifts and removed features so engineers do not reintroduce deprecated patterns.

## 4. What We Have Done
- `2026-12-09` — Curated §24–34 from `08-archive/tools/image-compressor/root-image-compressor.md` into `02-features/image-compressor/changelog.md` under Master Template.

## 5. What Remains
- Append new milestones cleanly to Section 9 and [[05-changelog/CHANGELOG]] when future engine/worker phases land.

## 6. What We Need To Do
- Keep [[02-features/image-compressor/architecture]] and this changelog aligned when `WorkerPool` or AVIF WASM lands.

## 7. What Can We Enhance
- Link individual git PR/commit hashes alongside future date entries.

## 8. Future Plans
- Track upcoming Phase 5+ WorkerPool and BPP rate-distortion milestones here.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created curated §24–34 `changelog.md` under Master Template | Docs vault restructuring (Stage B) | `docs/02-features/image-compressor/changelog.md` | `git checkout -- docs/02-features/image-compressor/changelog.md` |
