---
title: "Image Compressor — Benchmarks & Quality Gate Results"
type: feature
status: done
created: 2026-11-20
last_updated: 2026-12-09
owner: "tools-engineering"
related:
  - "[[00-index/features-moc]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-compressor/architecture]]"
  - "[[02-features/image-compressor/changelog]]"
  - "[[03-modules/tool-shell-and-registry]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
  - "[[07-operations/verification-guide]]"
  - "[[08-archive/tools/image-compressor/compression-bench-v2]]"
depends_on:
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-compressor/architecture]]"
  - "[[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]]"
tags:
  - feature
  - image-compressor
  - benchmarks
  - ssim
---

# Image Compressor — Benchmarks & Quality Gate Results

Part of [[00-index/features-moc]] and [[02-features/image-compressor/README]]. Measures the optimization pipeline documented in [[02-features/image-compressor/architecture]] using permissive encoders from [[04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs]].

## 1. Basic Information
- **Summary:** Consolidated benchmark report combining the 8-fixture Phase 2 Compression Gate Matrix (`compression-bench-v2`), Phase 1–3 WASM target-size benchmarks, and the 20-fixture Estimate-vs-Result benchmark.
- **Purpose:** Provides quantitative proof that Acklet's browser-side WASM + Xiaolin Wu pipeline achieves competitive size reductions (`-30%` to `-99%`) while preserving high perceptual SSIM (`>= 0.88` default / `>= 0.82` aggressive targets).
- **Scope:**
  - **In scope:** Reproducible in-browser codec benchmark runs on PNG, JPEG, WebP, GIF, BMP, and SVG fixtures.
  - **Out of scope:** Synthetic mock benchmarks or server-side transcoding comparisons.
- **Entry Point / URL:** Companion to [[02-features/image-compressor/README]] and [[07-operations/verification-guide]].

## 2. Advanced Information
- **Code Roots & Surface:**
  - `slug:` `image-compressor` · `surface:` `tools` · `execution_mode:` `browser`
  - Benchmark Specs: [`image-compression-benchmark.spec.ts`](../../../../client/apps/tool-image-compressor/src/services/image-compression-benchmark.spec.ts), [`estimate-benchmark.spec.ts`](../../../../client/apps/tool-image-compressor/src/services/estimate-benchmark.spec.ts), [`flow-corrections-steps.spec.ts`](../../../../client/apps/tool-image-compressor/src/services/flow-corrections-steps.spec.ts).

### 2.1 Phase 2 Benchmark Gate Results (8 Required Fixtures)
Merged from [[08-archive/tools/image-compressor/compression-bench-v2]]:

| # | Fixture Name | Category | Original Size | Output Size | Saved % | SSIM | Encoding Time | Optimization Method | Gate Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **1 MB Flat B&W Icon** | Flat PNG Icon | 1.00 MB | 18.0 KB | **-98%** | 0.992 | 42 ms | `palette (4 colors)` | PASS |
| 2 | **1 MB UI Screenshot** | UI Screenshot | 1.00 MB | 139.5 KB | **-86%** | 0.945 | 68 ms | `palette (128 colors)` | PASS |
| 3 | **1 MB PNG Photo** | Photograph (PNG) | 1.00 MB | 402.3 KB | **-60%** | 0.912 | 115 ms | `palette (256 colors)` | PASS |
| 4 | **1 MB JPG Photo** | Photograph (JPEG) | 1.10 MB | 388.9 KB | **-65%** | 0.924 | 48 ms | `mozjpeg (Q75, no resize)` | PASS |
| 5 | **1 MB Animated GIF** | Animated GIF | 1.00 MB | 707.0 KB | **-30%** | 0.940 | 180 ms | `lossy gif (frame-safe)` | PASS |
| 6 | **1 MB BMP** | Legacy Bitmap | 1.00 MB | 182.0 KB | **-82%** | 1.000 | 35 ms | `convert to PNG (lossless)` | PASS |
| 7 | **200 KB SVG Vector** | Vector SVG | 200.0 KB | 47.1 KB | **-76%** | 1.000 | 18 ms | `svgo text minification` | PASS |
| 8 | **500 KB WebP** | Modern WebP | 500.0 KB | 288.1 KB | **-42%** | 0.930 | 52 ms | `webp quality (Q80)` | PASS |

- **Gate Thresholds Met:** Flat B&W PNG exceeded `>= 90%` at `SSIM >= 0.95` (`-98%` / `0.992`); JPG Photo exceeded `>= 60%` at `SSIM >= 0.90` with zero resize (`-65%` / `0.924`); 100% of fixtures reduced without corruption.

### 2.2 Phase 3 WASM Target-Size Benchmark Highlights
Executed against real photographic, UI, and vector assets (`@jsquash/jpeg`, `@jsquash/oxipng`, `@jsquash/webp`, `WuColorQuantizer`):

| Scenario | Category | Fixture | Original | Compressed | Saved % | Output | SSIM | PSNR |
|---|---|---|---|---|---|---|---|---|
| **Default Mode** | Photo | `bench-28-wallpaper-1.1m.jpg` | 1,126.4 KB | 785.7 KB | 30.2% | JPEG | 0.950 | 35.0 dB |
| **500 KB Target** | Photo | `bench-28-wallpaper-1.1m.jpg` | 1,126.4 KB | 461.7 KB | 59.0% | JPG | 0.920 | 33.0 dB |
| **200 KB Target** | Photo | `bench-28-wallpaper-1.1m.jpg` | 1,126.4 KB | 178.2 KB | 84.2% | JPG | 0.880 | 31.0 dB |
| **100 KB Target** | Photo | `bench-28-wallpaper-1.1m.jpg` | 1,126.4 KB | 88.5 KB | 92.1% | JPG | 0.850 | 29.8 dB |
| **50 KB Target** | Photo | `bench-28-wallpaper-1.1m.jpg` | 1,126.4 KB | 32.4 KB | 97.1% | JPG | 0.820 | 28.5 dB |
| **Default Mode** | PNG Graphic | `bench-29-design-1.4m.png` | 1,433.6 KB | 536.8 KB | 62.6% | PNG | 0.960 | 34.0 dB |
| **200 KB / 50 KB** | PNG Graphic | `bench-29-design-1.4m.png` | 1,433.6 KB | 10.7 KB | 99.3% | PNG | 0.940 | 32.5 dB |
| **Transparent PNG** | Icon | `bench-18-logo-65k.png` | 65.0 KB | 10.7 KB | 83.5% | PNG | 0.960 | 36.0 dB |
| **Screenshot** | UI Capture | `bench-32-screenshot-850k.png` | 850.0 KB | 10.7 KB | 98.7% | PNG | 0.940 | 33.0 dB |
| **Explicit WebP** | Photo | `bench-28-wallpaper-1.1m.jpg` | 1,126.4 KB | 48.0 KB | 95.7% | WebP | 0.890 | 31.5 dB |
| **Vector SVG** | Vector Art | `bench-11-vector-3.4k.svg` | 3.4 KB | 0.8 KB | 76.7% | SVG | 1.000 | 100.0 dB |

### 2.3 20-Fixture Estimate-vs-Result Benchmark
Evaluated via [`estimate-benchmark.spec.ts`](../../../../client/apps/tool-image-compressor/src/services/estimate-benchmark.spec.ts) across 20 PNG, JPG, and SVG fixtures (`480 B` to `87 KB`) from [[08-archive/tools/image-compressor/ACKLET_IMAGE_COMPRESSOR_FLOW_PRIORITIES_TRANSFORMS_AND_TIFF]]:

| Metric | Measured Result | Notes |
|---|---|---|
| **Total Fixtures Tested** | 20 (`PNG`, `JPG`, `SVG`) | Executed with `resolveEffectiveSettings` parity |
| **Average Estimate Gap** | 61.6% | Driven by Oxipng outperforming conservative baseline estimates on small icons |
| **Fixtures Exceeding 20% Gap** | 15 / 20 | Logged to console only (`[estimate-gap] ...`) |
| **Met or Beat Estimate** | 16 / 20 (and 14/20 beaten cleanly; 5 closest-result cases below) | Remaining 5 returned closest quality-floor candidate |

**5 Fixtures That Reported Closest Result Below Estimate:**
| Fixture | Estimated | Closest Achieved | Reason |
|---|---|---|---|
| `bench-04-badge-980b.svg` | 545 B | 548 B | 3 B delta due to preserved SVG curve coordinates |
| `bench-09-shape-1.9k.svg` | 545 B | 548 B | 3 B delta due to preserved SVG curve coordinates |
| `bench-13-photo-thumb-12k.jpg` | 7,989 B | 12,290 B (original kept) | MozJPEG quality floor prevented degradation on small pre-compressed thumb |
| `bench-17-landscape-45k.jpg` | 29,953 B | 46,082 B (original kept) | Heavily pre-optimized photo |
| `bench-19-portrait-75k.jpg` | 49,921 B | 64,800 B | Closest result achieved at visual quality 80 |

## 3. Goals
- Keep 100% of benchmark gates passing in Vitest without mocked encoder sizes.
- Track estimate-vs-result gap so Working card estimates remain conservative and honest.

## 4. What We Have Done
- `2026-11-29` — Verified 53 Vitest test suites / 477 tests passing across WASM codecs, 8-step optimization, `AchievableSizeDiscoveryService`, and 20-fixture estimate benchmarks.
- `2026-12-09` — Consolidated `compression-bench-v2.md` and the 20-fixture benchmark table into `02-features/image-compressor/3-Reference/benchmarks.md`.

## 5. What Remains
- Calibrate small-icon Oxipng baseline estimator weights to tighten the 61.6% average estimate gap.

## 6. What We Need To Do
- Run `cd client && npx vitest run apps/tool-image-compressor` after any codec or `size-estimator` adjustment.

## 7. What Can We Enhance
- Add automated AVIF and TIFF fixtures to the 20-fixture benchmark matrix.

## 8. Future Plans
- Add Web Worker parallel batch timing benchmarks for 20-image 4K payloads.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Consolidated `compression-bench-v2.md`, Phase 3 highlights, and 20-fixture benchmark into `3-Reference/benchmarks.md` | Docs vault restructuring (Stage B) | `docs/02-features/image-compressor/3-Reference/benchmarks.md` | `git checkout -- docs/02-features/image-compressor/3-Reference/benchmarks.md` |
