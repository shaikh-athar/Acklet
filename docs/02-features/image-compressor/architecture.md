---
title: "Image Compressor — Compression Architecture & Engine Guide"
type: feature
status: done
created: 2026-10-15
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-compressor/responsive-ui]]"
  - "[[02-features/image-compressor/changelog]]"
  - "[[02-features/image-compressor/3-Reference/benchmarks]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
depends_on:
  - "[[02-features/image-compressor/README]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
tags:
  - feature
  - image-compressor
  - architecture
  - wasm
---

# Image Compressor — Compression Architecture & Engine Guide

Part of [[00-index/features-moc]] and [[02-features/image-compressor/README]]. Built on [[03-modules/tool-shell-and-registry]] with permissive encoders mandated by [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]].

## 1. Basic Information
- **Summary:** Technical specification of the current browser-side image compression pipeline, covering WASM/pure-TS encoders, the 8-step candidate optimization engine, `AchievableSizeDiscoveryService`, 3-tier setting priority, non-destructive transforms, and TIFF support.
- **Purpose:** Provides a single source of truth for how Acklet Image Compressor guarantees strict target-size ceilings, format safety, and perceptual quality without server uploads or GPL licensing risk.
- **Scope:**
  - **In scope:** Shipped `client/apps/tool-image-compressor/src/` services, codecs, caching, SSIM/PSNR scoring, and status unification (`ResultStatus`).
  - **Out of scope:** Rejected/outdated `libimagequant` GPLv3 proposals (replaced by Xiaolin Wu + Oxipng WASM per [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]).
- **Entry Point / URL:** Companion to [[02-features/image-compressor/README]] (`https://imagecompressor.acklet.com`).

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `image-compressor` · `surface:` `tools` · `execution_mode:` `browser`
  - Key services: [`intelligent-optimization-engine.ts`](../../../client/apps/tool-image-compressor/src/services/intelligent-optimization-engine.ts), [`target-size-optimizer.service.ts`](../../../client/apps/tool-image-compressor/src/services/target-size-optimizer.service.ts), [`achievable-size-discovery.service.ts`](../../../client/apps/tool-image-compressor/src/services/achievable-size-discovery.service.ts), [`wasm-codecs.adapter.ts`](../../../client/apps/tool-image-compressor/src/services/wasm-codecs.adapter.ts), [`image-encoder.service.ts`](../../../client/apps/tool-image-compressor/src/services/image-encoder.service.ts), [`image-optimizer.util.ts`](../../../client/apps/tool-image-compressor/src/services/image-optimizer.util.ts), [`candidate-cache.util.ts`](../../../client/apps/tool-image-compressor/src/services/candidate-cache.util.ts), [`result-status.util.ts`](../../../client/apps/tool-image-compressor/src/services/result-status.util.ts).

### 2.1 Core Architectural Invariants
1. **100% In-Browser Privacy:** Zero bytes leave browser RAM; verified by [`network-isolation.spec.ts`](../../../client/apps/tool-image-compressor/src/services/network-isolation.spec.ts).
2. **Strict Format Preservation:** `ORIGINAL` never silently converts formats (PNG stays PNG, JPG stays JPG, WebP stays WebP); format change happens only on explicit user selection.
3. **Target Size as a Strict Ceiling:** In Target-Size Mode, any candidate with `Blob.size > targetBytes` is rejected; actual `Blob.size` is always measured from real encoder output.
4. **Always Produce a Result:** Negative failure badges (`.no-reduction-tag`) are removed; if all candidates exceed original bytes, the original file is returned cleanly.
5. **Permissive Commercial Licensing ([[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]):** Uses Apache-2.0 `@jsquash/*` WASM modules and MIT/public-domain pure-TS `WuColorQuantizer` (`libimagequant` GPLv3 and `gifsicle` GPLv2 were explicitly rejected).

### 2.2 Integrated WASM & Pure-TS Codecs
| Format | Encoder / Codec | License | Key Capabilities |
|---|---|---|---|
| **JPEG** | `@jsquash/jpeg` (`1.6.0`, MozJPEG WASM) + canvas fallback | Apache-2.0 | Progressive scans (`SOF2`), Trellis quantization, optimized Huffman coding, Q1–Q100, APP1–APP15/COM lossless strip. |
| **WebP** | `@jsquash/webp` (`1.5.0`, libwebp WASM) + canvas fallback | Apache-2.0 | Lossy (`method` 4/5) and Lossless (`VP8L` at Q100), alpha cleanup, transparency preservation. |
| **PNG** | `@jsquash/oxipng` (`2.3.0`, Oxipng WASM) + `WuColorQuantizer` | Apache-2.0 / MIT | Lossless multi-filter Zopfli/Deflate + Xiaolin Wu 3D color-cube indexed PNG (`Color Type 3`, `PLTE`+`tRNS`) with serpentine Floyd-Steinberg dithering. |
| **TIFF** | [`tiff.codec.ts`](../../../client/apps/tool-image-compressor/src/codecs/tiff.codec.ts) + `ImageCapabilityService` | MIT (in-house) | Decodes `II`/`MM`, Uncompressed (1), LZW (5), PackBits (32773), Deflate (8/32946), 8-bit & 16-bit (`Math.round((v/65535)*255)`). Original format outputs PNG (graphics) or JPG (photos) while keeping TIFF card badge. |
| **SVG / BMP / Decoders** | `minifySvgText` + 35 pure-TS decoders (`src/codecs/*`) | MIT (in-house) | Strips XML/editor metadata from SVGs; decodes PSD, RAW, EXR, HDR, QOI, TGA, ICO, ICNS, GIF, APNG, etc. |

- **Dual-Environment WASM Adapter (`wasm-codecs.adapter.ts`):** Lazy-loads ES modules in the browser, compiles `.wasm` from disk in Node/Vitest, slices shared V8 `ArrayBuffer` views (`data.buffer.slice(byteOffset, byteOffset + byteLength)`) to prevent Rust `unwrap_throw`, and falls back to Canvas `toBlob` if WASM fails.

### 2.3 The 8-Step Candidate-Based Optimization Engine
Implemented in [`intelligent-optimization-engine.ts`](../../../client/apps/tool-image-compressor/src/services/intelligent-optimization-engine.ts) and [`target-size-optimizer.service.ts`](../../../client/apps/tool-image-compressor/src/services/target-size-optimizer.service.ts):

```mermaid
flowchart TD
    S1["1. Analyze Input & Target Bytes\n(Dimensions, Format, Alpha, exactTargetBytes)"] --> S2["2. Identify Compatible Codecs\n(MozJPEG, Oxipng+Wu, libwebp, PackBits/PNG/JPG)"]
    S2 --> S3["3. Bounded Candidate Exploration\n(Anchors + Binary Search + 128-entry FIFO Cache)"]
    S3 --> S4["4. Measure Actual Output Bytes\n(Blob.size, zero formula estimates)"]
    S4 --> S5["5. Perceptual Quality Evaluation\n(SSIM & PSNR on decoded output)"]
    S5 --> S6{"6. Reject Constraint Violators\n(Size > target, format/size drift, lossy in lossless)"}
    S6 -- "Violates" --> Rej["Reject Candidate"]
    S6 -- "Valid" --> Pool["Valid Candidates Pool"]
    Pool --> S7{"7. Rank Valid Candidates\nOperating Mode?"}
    S7 -- "Target-Size Mode" --> R1["Highest SSIM\n(tie-break: smaller if delta SSIM <= 0.015)"]
    S7 -- "Best-Compression Mode" --> R2["Smallest size with SSIM >= 0.88"]
    R1 & R2 --> S8["8. Construct ResultStatus\n(originalSize, compressedSize, targetAchieved, closest)"]
    S6 -- "All rejected" --> Fall["Closest Achievable Candidate\n(targetUnreachable = true)"]
    Fall --> S8
```

- **Candidate Cache (`candidate-cache.util.ts`):** Keyed by `${width}x${height}:${mimeType}:q${quality}:${optionsHash}`, bounded to 128 entries (FIFO eviction) so repeated binary search or modal slider moves avoid duplicate WASM encodes.
- **3-Tier Settings Precedence (`resolveEffectiveSettings`):**
  1. **Priority 1:** Per-file `individualSettings` (target size, format, quality, transforms, resize).
  2. **Priority 2:** Panel `globalSettings` (when uncustomized).
  3. **Priority 3:** Default Working-card estimate (so estimate and actual compression match).
- **Search Order When Reaching Target/Estimate:** (1) Quality reduction down to config floor -> (2) Lossless re-encode -> (3) Explicit format change (only if chosen by user) -> (4) Incremental resize `[90, 80, 70, 60, 50]%` (only when resize is enabled).

### 2.4 `AchievableSizeDiscoveryService` & Customization Accuracy
Implemented in [`achievable-size-discovery.service.ts`](../../../client/apps/tool-image-compressor/src/services/achievable-size-discovery.service.ts):
- **Real Candidate Probing:** Runs actual codec encodes per image (cached by `${imageItem.id}_${targetFormat}`) to populate up to 3 strictly achievable `quickSizes`, `Better Quality`/`Balanced`/`Smallest` presets, and exact `[minAchievableBytes, maxAchievableBytes]` slider bounds.
  - PNG: lossless Oxipng level 4 + Xiaolin Wu `[256, 128, 64, 32, 16, 8]` colors.
  - JPEG: MozJPEG `[92, 85, 75, 60, 45, 30, 15]`.
  - WebP: VP8L lossless + lossy `[90, 75, 50, 30, 15, 5]`.
- **Unit Quantization Parity Safeguard:** `validateTargetFeasibility()` treats targets matching `formatBytes(minAchievableBytes)` or within `<= 512` bytes rounding tolerance as achievable, eliminating paradoxical `"Target of 96 KB cannot be achieved (minimum achievable: 96 KB)"` errors.
- **Honest Unreachable Explanation:** When `targetBytes < minAchievableBytes`, surfaces `"Target of X KB cannot be achieved (minimum achievable: Y KB)"` without mutating user input or inserting `"Suggested:"` override prompts.

### 2.5 Non-Destructive Transforms & Unified `ResultStatus`
- **Transforms (`transform.service.ts`):** Crop, 90° left/right rotation, and horizontal/vertical flip execute before compression; `refreshTransformedPreview` swaps `item.width` and `item.height` on 90° rotations so cards, modals, and encoders stay synchronized.
- **Unified Status (`result-status.util.ts`):** Guarantees byte parity between card labels (`original → output (-X%)`), output summary headlines (`"Your images are now X% smaller."` or `"Your images are ready."`), and downloaded `Blob` sizes.

## 3. Goals
- Keep estimate-to-compression parity deterministic via `resolveEffectiveSettings` and real-codec probing.
- Maintain 100% browser-local execution with bounded memory (`128`-entry FIFO cache, immediate `URL.revokeObjectURL`).
- Achieve competitive compression ratios without GPL dependencies.

## 4. What We Have Done
- `2026-11-29` — Shipped Phase 1–4 engine: `@jsquash/*` WASM codecs, 8-step optimization engine, `AchievableSizeDiscoveryService`, 3-tier priority hierarchy, live transforms, and TIFF decode/export.
- `2026-12-09` — Consolidated current architecture into `02-features/image-compressor/architecture.md`, removing the superseded `libimagequant` roadmap.

## 5. What Remains
- Keep `estimate-benchmark.spec.ts` calibrated so tiny-icon Oxipng estimates stay within expected gap thresholds.

## 6. What We Need To Do
- Add Worker-thread execution wrapper around `IntelligentOptimizationEngine` for large 4K multi-file batches.

## 7. What Can We Enhance
- Add rate-distortion BPP prediction to seed MozJPEG/WebP binary search within ±7 quality points.
- Auto-tune `4:4:4` vs `4:2:0` chroma subsampling based on `classifyImageContent()` (`screenshot`/`logo-icon` vs `photo`).

## 8. Future Plans
- Evaluate background-worker AVIF WASM encoding once cross-browser bundle overhead drops below target budgets.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Authored current `architecture.md` (8-step engine, `AchievableSizeDiscoveryService`, TIFF/transforms, no `libimagequant` roadmap) | Docs vault restructuring (Stage B) | `docs/02-features/image-compressor/architecture.md` | `git checkout -- docs/02-features/image-compressor/architecture.md` |
| 2026-11-29 | Integrated 3-tier priority, transforms, TIFF, and `AchievableSizeDiscoveryService` | Phase 4 & flow overhaul | `client/apps/tool-image-compressor/src/services/*` | Revert Phase 4 service commits |
