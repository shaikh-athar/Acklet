---
title: "ADR-003: Encoder Licensing and Pure-TS/Permissive Codecs"
type: decision
status: done
created: 2026-11-13
last_updated: 2026-12-09
owner: "Acklet Platform Engineering"
related:
  - "[[00-index/decisions-moc]]"
  - "[[04-decisions/README]]"
  - "[[07-operations/third-party-notices-and-licenses]]"
  - "[[02-features/image-compressor/README]]"
  - "[[02-features/image-converter/README]]"
depends_on:
  - "[[04-decisions/README]]"
tags:
  - acklet
  - decision
  - adr
  - licensing
  - codecs
---

# ADR-003: Encoder Licensing and Pure-TS/Permissive Codecs

## 1. Basic Information
- **Decision Status:** Accepted (recorded in [[04-decisions/README]] and indexed under [[00-index/decisions-moc]]).
- **Context & Summary:** Client-side image compression and conversion require high-quality encoders (PNG quantization, GIF, WebP, JPEG, TIFF, PSD, HDR, RAW, etc.). Strong copyleft encoders such as `libimagequant` (GPLv3 / paid commercial) and `gifsicle` (GPLv2) create viral licensing obligations for commercial SaaS distribution. Acklet bans GPL/AGPL/LGPL copyleft dependencies in frontend bundles and standardizes on cleanroom Pure-TypeScript and MIT/BSD/Apache-2.0/ISC codecs.
- **Scope:** `tools` (`tool-image-compressor`, `tool-file-converter`) and compliance inventory [[07-operations/third-party-notices-and-licenses]].

## 2. Advanced Information
- **Options Considered:**
  1. *Option A (Chosen — Cleanroom Pure-TS + Permissive MIT/BSD/Apache-2.0 WASM):* Use `@jsquash/jpeg`, `@jsquash/oxipng`, `@jsquash/webp` (Apache-2.0 / MIT / BSD), native browser Canvas/ImageBitmap APIs, Xiaolin Wu 3D Color Cube Quantizer (`WuColorQuantizer`, Public Domain / MIT equivalent) + bidirectional serpentine Floyd-Steinberg dithering for PNG quantization, and 23 cleanroom Pure-TS codecs (`QoiCodec`, `BmpCodec`, `TiffCodec`, `GifCodec`, `PsdCodec`, etc.). Pros: zero copyleft risk, zero license fees, small bundle footprint, full commercial SaaS safety. Cons: Wu quantizer achieves slightly lower perceptual SSIM (~0.88 vs ~0.92) than `libimagequant` on continuous-tone photos (while matching `SSIM >= 0.99` on flat graphics/UI).
  2. *Option B (Rejected — Bundle `libimagequant` WASM / `gifsicle` WASM):* Rejected because bundling GPLv3/GPLv2 binaries into the web client would require open-sourcing the Acklet frontend under GPL or purchasing commercial OEM licenses.
  3. *Option C (Rejected — Bundle `libheif-js` LGPL-3.0 / `mupdf` AGPL-3.0):* Rejected due to LGPL/AGPL redistribution constraints and multi-megabyte WASM size overhead.
- **Consequences & Trade-offs:**
  - All candidate codecs must pass license vetting in [[07-operations/third-party-notices-and-licenses]] before `npm install`.
  - Cleanroom Pure-TS codecs remove external dependencies (`ag-psd`, `UTIF.js`, `resvg-js`) while keeping conversion 100% in-browser.
- **Code & Config Affected:**
  - [client/package.json](../../client/package.json) (`@jsquash/jpeg`, `@jsquash/oxipng`, `@jsquash/webp`)
  - [client/apps/tool-file-converter/src/services/image-codecs/](../../client/apps/tool-file-converter/src/services/image-codecs/)
  - [client/apps/tool-image-compressor/](../../client/apps/tool-image-compressor/)

## 3. Goals
- Guarantee 100% commercial SaaS compliance across all frontend bundles with zero GPL/AGPL exposure.
- Deliver competitive client-side compression ratios and format coverage without external server round-trips.

## 4. What We Have Done
- `2026-11-13` — Completed license audit (`licenses.md` & `third-party-notices.md`) rejecting `libimagequant` and `gifsicle` and standardizing on Xiaolin Wu + `@jsquash/*` + Pure-TS codecs.
- `2026-12-09` — Codified policy as `ADR-003` and merged license tables into [[07-operations/third-party-notices-and-licenses]].

## 5. What Remains
- Audit any future AVIF or JPEG XL WASM additions against Apache-2.0 / BSD-2-Clause before enabling in production builds.

## 6. What We Need To Do
- Keep [[07-operations/third-party-notices-and-licenses]] updated whenever a new codec or WASM dependency is added to `client/package.json`.

## 7. What Can We Enhance
- Add a CI check (`license-checker` or allowlist script) failing PRs that introduce GPL/AGPL/LGPL dependencies into `client/`.

## 8. Future Plans
- Revisit commercial `libimagequant` licensing only if enterprise customers explicitly require Voronoi-level lossy PNG quantization beyond Xiaolin Wu.

## 9. Change History

| date | change | requirement or reason | files affected | how to revert |
|---|---|---|---|---|
| 2026-12-09 | Created `ADR-003` formalizing Pure-TS and permissive codec policy | Phase 2/3 licensing & architecture decision | `docs/04-decisions/ADR-003-encoder-licensing-and-pure-ts-codecs.md` | Supersede ADR with commercial license procurement |
